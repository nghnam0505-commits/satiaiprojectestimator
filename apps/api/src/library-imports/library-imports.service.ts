import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type LibraryImportKind } from '@prisma/client';
import { createHash } from 'node:crypto';
import {
  LIBRARY_IMPORT_FIELDS, LIBRARY_IMPORT_KINDS, autoMapLibraryColumns, normalizeVi, unitCode,
  type LibraryImportAction, type LibraryImportConfirmInput, type LibraryImportPreviewInput,
} from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { MaterialsService } from '../materials/materials.service';
import { formatSupplierCode, nextSequence } from '../common/code-sequence';
import { SheetError, buildTemplate, parseLibraryRows, readSheet, type ParsedLibraryRow } from './library-import-parser';

export interface PreviewRow extends ParsedLibraryRow {
  action: LibraryImportAction;
  /** Lý do của hành động đề xuất (trùng mã, phiên bản mới…) */
  reason: string | null;
  /** Dữ liệu có sẵn trùng tên – người dùng có thể vẫn chọn tạo mới */
  duplicateOf: string | null;
  canForceCreate: boolean;
}

const ENTITY: Record<LibraryImportKind, string> = { MATERIAL: 'material', SUPPLIER: 'supplier', NORM: 'norm', LABOR_RATE: 'labor_rate' };
const same = (a: unknown, b: unknown) => String(a ?? '').trim() === String(b ?? '').trim();
const sameNum = (a: Prisma.Decimal | null, b: string | null) => (a === null ? b === null : b !== null && a.equals(new Prisma.Decimal(b)));

@Injectable()
export class LibraryImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
    private readonly materials: MaterialsService,
  ) {}

  template(kind: LibraryImportKind) {
    return buildTemplate(kind, LIBRARY_IMPORT_KINDS[kind]);
  }

  list(kind: LibraryImportKind) {
    return this.prisma.libraryImportBatch.findMany({
      where: { kind }, orderBy: { createdAt: 'desc' }, take: 50,
      select: { id: true, kind: true, status: true, fileName: true, sheetName: true, summary: true, createdAt: true, confirmedAt: true },
    });
  }

  async get(kind: LibraryImportKind, id: string) {
    const b = await this.prisma.libraryImportBatch.findFirst({ where: { id, kind } });
    if (!b) throw new NotFoundException('Không tìm thấy phiên nhập Excel');
    return b;
  }

  /** Bước 1: đọc file, kiểm tra, đối chiếu thư viện → lưu bản xem trước (CHƯA ghi vào thư viện). */
  async preview(kind: LibraryImportKind, file: { buffer: Buffer; originalname: string } | undefined, input: LibraryImportPreviewInput) {
    if (!file?.buffer?.length) throw new BadRequestException('Chọn file Excel (.xlsx) để nhập');
    if (!/\.(xlsx|xlsm)$/i.test(file.originalname)) throw new BadRequestException('Chỉ hỗ trợ file .xlsx / .xlsm (file .xls cũ: lưu lại dạng .xlsx)');
    let sheet;
    try {
      sheet = await readSheet(file.buffer, { sheetName: input.sheetName, headerRow: input.headerRow });
    } catch (e) {
      if (e instanceof SheetError) throw new BadRequestException(e.message);
      throw e;
    }
    const fields = LIBRARY_IMPORT_FIELDS[kind];
    const mapping = input.mapping ?? autoMapLibraryColumns(kind, sheet.headers);
    for (const [key, col] of Object.entries(mapping)) {
      if (!fields.some((f) => f.key === key)) throw new BadRequestException(`Trường "${key}" không thuộc ${LIBRARY_IMPORT_KINDS[kind].toLowerCase()}`);
      if (!sheet.headers[col]) throw new BadRequestException(`Cột ${col} không có tiêu đề ở dòng ${input.headerRow}`);
    }
    const cols = Object.values(mapping);
    if (new Set(cols).size !== cols.length) throw new BadRequestException('Mỗi cột Excel chỉ gán cho một trường');
    const missing = fields.filter((f) => f.required && !mapping[f.key]);

    const parsed = missing.length ? [] : parseLibraryRows(kind, sheet.rows, mapping);
    const rows = await this.match(kind, parsed);
    const count = (a: LibraryImportAction) => rows.filter((r) => r.action === a).length;
    const summary = {
      totalRows: sheet.totalRows, readRows: sheet.rows.length, truncated: sheet.totalRows > sheet.rows.length,
      rows: rows.length, create: count('CREATE'), newVersion: count('NEW_VERSION'), skip: count('SKIP'), error: count('ERROR'),
      withWarnings: rows.filter((r) => r.warnings.length).length,
      missingRequired: missing.map((f) => f.header),
    };
    const userId = await this.currentUser.getId();
    const b = await this.prisma.libraryImportBatch.create({
      data: {
        kind, fileName: file.originalname.slice(0, 255), sha256: createHash('sha256').update(file.buffer).digest('hex'),
        sheetName: sheet.sheetName, headerRow: input.headerRow, mapping, rows: rows as unknown as Prisma.InputJsonValue,
        summary: summary as unknown as Prisma.InputJsonValue, createdBy: userId,
        status: missing.length || rows.length === 0 ? 'CANCELLED' : 'DRAFT',
      },
    });
    await this.audit.log({ entityType: 'library_import', entityId: b.id, action: 'PREVIEW', after: { kind, fileName: b.fileName, summary }, userId });
    return { ...b, sheets: sheet.sheets, headers: sheet.headers };
  }

  /** Đối chiếu với thư viện: không ghi đè; trùng mã → bỏ qua / phiên bản mới; trùng tên → bỏ qua (cho phép tạo mới nếu người dùng chọn). */
  private async match(kind: LibraryImportKind, parsed: ParsedLibraryRow[]): Promise<PreviewRow[]> {
    const base = (p: ParsedLibraryRow): PreviewRow => ({
      ...p, action: p.errors.length ? 'ERROR' : 'CREATE', reason: p.errors.length ? 'Có lỗi – sửa file rồi tải lại' : null, duplicateOf: null, canForceCreate: false,
    });
    const rows = parsed.map(base);
    const ok = rows.filter((r) => r.action !== 'ERROR');

    if (kind === 'MATERIAL') {
      const codes = ok.map((r) => r.values.code).filter((x): x is string => !!x);
      const names = ok.map((r) => normalizeVi(r.values.name));
      const [byCode, byName, units, cats] = await Promise.all([
        this.prisma.material.findMany({ where: { code: { in: codes } }, select: { code: true, name: true, deletedAt: true } }),
        this.prisma.material.findMany({ where: { deletedAt: null, normalizedName: { in: names } }, select: { code: true, normalizedName: true, model: true } }),
        this.prisma.unit.findMany({ select: { code: true } }),
        this.prisma.materialCategory.findMany({ where: { deletedAt: null }, select: { code: true, name: true } }),
      ]);
      const unitCodes = new Set(units.map((u) => u.code));
      for (const r of ok) {
        const v = r.values;
        if (v.unit && !unitCodes.has(unitCode(v.unit))) r.warnings.push({ field: 'unit', message: `Đơn vị "${v.unit}" chưa có – sẽ được tạo khi xác nhận` });
        if (v.category) {
          const n = normalizeVi(v.category);
          const c = cats.find((x) => x.code.toUpperCase() === v.category!.toUpperCase() || normalizeVi(x.name) === n);
          if (!c) r.warnings.push({ field: 'category', message: `Không có nhóm "${v.category}" – để trống nhóm` });
        }
        const hit = v.code ? byCode.find((m) => m.code === v.code) : undefined;
        if (hit) {
          r.action = 'SKIP';
          r.reason = hit.deletedAt ? `Mã ${hit.code} thuộc vật tư đã xóa – không dùng lại mã` : `Mã ${hit.code} đã có (${hit.name}) – không ghi đè`;
          continue;
        }
        const dup = byName.find((m) => m.normalizedName === normalizeVi(v.name) && (normalizeVi(m.model) === normalizeVi(v.model) || !m.model || !v.model));
        if (dup) {
          r.action = 'SKIP';
          r.reason = `Trùng tên với ${dup.code}${dup.model ? ` (model ${dup.model})` : ''}`;
          r.duplicateOf = dup.code;
          r.canForceCreate = true;
        }
      }
    } else if (kind === 'SUPPLIER') {
      const taxes = ok.map((r) => r.values.taxCode).filter((x): x is string => !!x);
      const [byTax, all] = await Promise.all([
        this.prisma.supplier.findMany({ where: { deletedAt: null, taxCode: { in: taxes } }, select: { code: true, name: true, taxCode: true } }),
        this.prisma.supplier.findMany({ where: { deletedAt: null }, select: { code: true, name: true } }),
      ]);
      for (const r of ok) {
        const hit = r.values.taxCode ? byTax.find((s) => s.taxCode === r.values.taxCode) : undefined;
        if (hit) {
          r.action = 'SKIP';
          r.reason = `MST ${hit.taxCode} đã thuộc ${hit.code} – ${hit.name} – không ghi đè`;
          continue;
        }
        const dup = all.find((s) => normalizeVi(s.name) === normalizeVi(r.values.name));
        if (dup) {
          r.action = 'SKIP';
          r.reason = `Trùng tên với ${dup.code}`;
          r.duplicateOf = dup.code;
          r.canForceCreate = true;
        }
      }
    } else {
      const codes = ok.map((r) => r.values.code!);
      const existing = kind === 'NORM'
        ? await this.prisma.norm.findMany({ where: { code: { in: codes } }, orderBy: { version: 'desc' } })
        : await this.prisma.laborRate.findMany({ where: { code: { in: codes } }, orderBy: { version: 'desc' } });
      for (const r of ok) {
        const latest = existing.find((e) => e.code === r.values.code);
        if (!latest) continue;
        const v = r.values;
        const unchanged = kind === 'NORM'
          ? (() => {
              const n = latest as (typeof existing)[number] & { normType: string; value: Prisma.Decimal; baseUnit: string };
              return same(n.name, v.name) && n.normType === v.normType && sameNum(n.value, v.value) && same(n.unit, v.unit) && same(n.baseUnit, v.baseUnit)
                && same(n.scope, v.scope) && same(n.referenceSource, v.referenceSource) && same(n.note, v.note);
            })()
          : (() => {
              const l = latest as (typeof existing)[number] & { rate: Prisma.Decimal; trade: string | null; effectiveFrom: Date | null };
              return same(l.name, v.name) && same(l.trade, v.trade) && same(l.unit, v.unit) && sameNum(l.rate, v.rate) && same(l.referenceSource, v.referenceSource)
                && same(l.effectiveFrom?.toISOString().slice(0, 10), v.effectiveFrom) && same(l.scope, v.scope) && same(l.note, v.note);
            })();
        if (unchanged) {
          r.action = 'SKIP';
          r.reason = `Giống hệt phiên bản ${latest.version} đang có – không cần nhập`;
        } else {
          r.action = 'NEW_VERSION';
          r.reason = `Mã ${latest.code} đã có (phiên bản ${latest.version}) – tạo phiên bản ${latest.version + 1}, chờ xác nhận mới dùng được trong BOQ`;
        }
      }
    }
    return rows;
  }

  async cancel(kind: LibraryImportKind, id: string) {
    await this.get(kind, id);
    const userId = await this.currentUser.getId();
    const res = await this.prisma.libraryImportBatch.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'CANCELLED' } });
    if (!res.count) throw new ConflictException('Chỉ hủy được phiên đang chờ xác nhận');
    await this.audit.log({ entityType: 'library_import', entityId: id, action: 'CANCEL', userId });
    return { id, status: 'CANCELLED' };
  }

  /** Bước 2: người dùng xác nhận → ghi tất cả trong MỘT giao dịch; lỗi ở bất kỳ dòng nào → không ghi gì. */
  async confirm(kind: LibraryImportKind, id: string, input: LibraryImportConfirmInput) {
    const batch = await this.get(kind, id);
    if (batch.status !== 'DRAFT') throw new ConflictException('Phiên nhập đã được xác nhận hoặc đã hủy');
    const rows = batch.rows as unknown as PreviewRow[];
    const exclude = new Set(input.excludeRows);
    const force = new Set(input.forceCreateRows);
    for (const n of force) {
      const r = rows.find((x) => x.row === n);
      if (!r || !r.canForceCreate) throw new BadRequestException(`Dòng ${n} không thể chọn "vẫn tạo mới"`);
    }
    const plan = rows.map((r) => ({
      r,
      action: (exclude.has(r.row) ? 'SKIP' : force.has(r.row) && r.action === 'SKIP' ? 'CREATE' : r.action) as LibraryImportAction,
    }));
    if (!plan.some((p) => p.action === 'CREATE' || p.action === 'NEW_VERSION')) throw new BadRequestException('Không có dòng nào để nhập');

    const userId = await this.currentUser.getId();
    const source = (row: number) => `Nhập Excel ${batch.fileName} / sheet "${batch.sheetName}" / dòng ${row}`;
    const result = await this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.libraryImportBatch.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'CONFIRMED' } });
        if (!locked.count) throw new ConflictException('Phiên nhập đã được xác nhận hoặc đã hủy');
        const out = { created: 0, newVersions: 0, skipped: 0, errors: 0, unitsCreated: [] as string[], records: [] as { row: number; id: string; code: string; action: string }[] };
        const unitCache = new Map<string, string>();
        const cats = kind === 'MATERIAL' ? await tx.materialCategory.findMany({ where: { deletedAt: null } }) : [];

        for (const { r, action } of plan) {
          if (action === 'ERROR') { out.errors++; continue; }
          if (action === 'SKIP') { out.skipped++; continue; }
          const v = r.values;
          try {
            let rec: { id: string; code: string };
            if (kind === 'MATERIAL') {
              const uc = unitCode(v.unit!);
              let unitId = unitCache.get(uc);
              if (!unitId) {
                let u = await tx.unit.findUnique({ where: { code: uc } });
                if (!u) {
                  u = await tx.unit.create({ data: { code: uc, name: v.unit!.slice(0, 50) } });
                  out.unitsCreated.push(u.name);
                  await this.audit.log({ entityType: 'unit', entityId: u.id, action: 'CREATE', after: u, userId }, tx);
                }
                unitId = u.id;
                unitCache.set(uc, unitId);
              }
              const cat = v.category ? cats.find((c) => c.code.toUpperCase() === v.category!.toUpperCase() || normalizeVi(c.name) === normalizeVi(v.category)) : undefined;
              if (v.code && (await tx.material.findUnique({ where: { code: v.code } }))) throw new ConflictException(`mã ${v.code} vừa được tạo bởi người khác`);
              rec = await this.materials.createInTx(tx, {
                code: v.code ?? undefined, name: v.name!, categoryId: cat?.id, disciplineCode: v.discipline ?? cat?.disciplineCode ?? undefined,
                brand: v.brand ?? undefined, model: v.model ?? undefined, specification: v.specification ?? undefined, origin: v.origin ?? undefined,
                unitId, description: v.description ?? undefined, isActive: true,
              }, userId);
            } else if (kind === 'SUPPLIER') {
              if (v.taxCode && (await tx.supplier.findFirst({ where: { taxCode: v.taxCode, deletedAt: null } }))) throw new ConflictException(`MST ${v.taxCode} vừa được tạo bởi người khác`);
              const seq = await nextSequence(tx, 'SUPPLIER');
              rec = await tx.supplier.create({
                data: {
                  code: formatSupplierCode(seq), name: v.name!, taxCode: v.taxCode, address: v.address, phone: v.phone, email: v.email, contactName: v.contactName,
                  paymentTerms: v.paymentTerms, deliveryTerms: v.deliveryTerms, warrantyTerms: v.warrantyTerms, note: v.note, isActive: true,
                  createdBy: userId, updatedBy: userId,
                },
              });
            } else if (kind === 'NORM') {
              const max = await tx.norm.aggregate({ where: { code: v.code! }, _max: { version: true } });
              const version = (max._max.version ?? 0) + 1;
              if (action === 'CREATE' && version > 1) throw new ConflictException(`mã ${v.code} vừa được tạo bởi người khác`);
              if (version > 1) await tx.norm.updateMany({ where: { code: v.code! }, data: { isActive: false } });
              rec = await tx.norm.create({
                data: {
                  code: v.code!, version, name: v.name!, normType: v.normType as never, value: new Prisma.Decimal(v.value!), unit: v.unit!, baseUnit: v.baseUnit!,
                  scope: v.scope, referenceSource: v.referenceSource, note: v.note, createdBy: userId,
                },
              });
            } else {
              const max = await tx.laborRate.aggregate({ where: { code: v.code! }, _max: { version: true } });
              const version = (max._max.version ?? 0) + 1;
              if (action === 'CREATE' && version > 1) throw new ConflictException(`mã ${v.code} vừa được tạo bởi người khác`);
              if (version > 1) await tx.laborRate.updateMany({ where: { code: v.code!, isActive: true }, data: { isActive: false } });
              rec = await tx.laborRate.create({
                data: {
                  code: v.code!, version, name: v.name!, trade: v.trade, unit: v.unit!, rate: new Prisma.Decimal(v.rate!), referenceSource: v.referenceSource!,
                  effectiveFrom: v.effectiveFrom ? new Date(`${v.effectiveFrom}T00:00:00Z`) : null, scope: v.scope, note: v.note, createdBy: userId,
                },
              });
            }
            await this.audit.log({
              entityType: ENTITY[kind], entityId: rec.id, action: action === 'NEW_VERSION' ? 'NEW_VERSION' : 'CREATE',
              after: { ...rec, source: source(r.row), libraryImportId: id }, userId,
            }, tx);
            out.records.push({ row: r.row, id: rec.id, code: rec.code, action });
            if (action === 'NEW_VERSION') out.newVersions++;
            else out.created++;
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            throw new BadRequestException(`Dòng ${r.row}: ${msg}. Chưa ghi dòng nào – hãy xem trước lại.`);
          }
        }
        await tx.libraryImportBatch.update({
          where: { id },
          data: { confirmedBy: userId, confirmedAt: new Date(), result: out as unknown as Prisma.InputJsonValue },
        });
        await this.audit.log({ entityType: 'library_import', entityId: id, action: 'CONFIRM', after: { ...out, records: out.records.length }, userId }, tx);
        return out;
      },
      { timeout: 300_000, maxWait: 10_000 },
    );
    return { id, status: 'CONFIRMED', result };
  }
}
