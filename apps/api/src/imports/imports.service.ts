import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type ImportRowDecision } from '@prisma/client';
import {
  IMPORT_COLUMN_ROLES, normalizeVi, unitCode,
  type ImportColumnRole, type ImportConfirmInput, type ImportCreateInput,
} from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { DocumentsService } from '../documents/documents.service';
import { MaterialsService } from '../materials/materials.service';
import { QuotesService } from '../materials/quotes.service';
import { parseImportRows, type ParsedImportRow, type RawRow, type RowIssue } from './import-parser';

type Parsed = ParsedImportRow['parsed'];
const REFERENCE_ROLES = [
  ['market_unit_price', 'MARKET_REFERENCE'],
  ['awarded_unit_price', 'AWARDED_BID_REFERENCE'],
  ['selling_unit_price', 'SELLING_REFERENCE'],
] as const;

@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
    private readonly documents: DocumentsService,
    private readonly materials: MaterialsService,
    private readonly quotes: QuotesService,
  ) {}

  /** Bước 1: đọc vùng dữ liệu theo mapping, kiểm tra lỗi, đối chiếu thư viện → lưu bản nháp (CHƯA ghi vào thư viện). */
  async create(input: ImportCreateInput) {
    const mapping = input.columnMapping as Record<string, ImportColumnRole>;
    const roles = Object.values(mapping).filter((r) => r !== 'ignore');
    const dup = roles.find((r, i) => roles.indexOf(r) !== i);
    if (dup) throw new BadRequestException(`Vai trò "${IMPORT_COLUMN_ROLES[dup]}" được gán cho nhiều cột – mỗi vai trò chỉ một cột`);
    if (!roles.includes('description')) throw new BadRequestException('Cần chọn cột Mô tả / Tên hạng mục');
    if (input.dataStartRow <= input.headerRow) throw new BadRequestException('Dòng dữ liệu đầu tiên phải nằm dưới dòng tiêu đề');
    if (input.dataEndRow && input.dataEndRow < input.dataStartRow) throw new BadRequestException('Dòng kết thúc phải ≥ dòng bắt đầu');

    const columns = Object.entries(mapping).filter(([, r]) => r !== 'ignore').map(([c]) => c);
    const { version, data } = await this.documents.excelRows(input.projectId, input.documentId, input.versionNo, {
      sheet: input.sheetName, startRow: input.dataStartRow, endRow: input.dataEndRow, columns,
    });
    const raw = (data as { rows: RawRow[]; endRow: number }).rows;
    const { rows, skipped } = parseImportRows(raw, mapping, { mergeContinuationRows: input.mergeContinuationRows });

    // Đối chiếu thư viện: theo mã vật tư trước, sau đó theo tên chuẩn hóa
    const codes = [...new Set(rows.map((r) => r.parsed.materialCode?.toUpperCase()).filter((x): x is string => !!x))];
    const names = [...new Set(rows.map((r) => normalizeVi(r.parsed.name)).filter(Boolean))];
    const [byCode, byName, units] = await Promise.all([
      this.prisma.material.findMany({ where: { deletedAt: null, code: { in: codes } }, select: { id: true, code: true } }),
      this.prisma.material.findMany({
        where: { deletedAt: null, normalizedName: { in: names } },
        select: { id: true, normalizedName: true, model: true },
      }),
      this.prisma.unit.findMany({ select: { code: true } }),
    ]);
    const codeMap = new Map(byCode.map((m) => [m.code, m.id]));
    const unitCodes = new Set(units.map((u) => u.code));

    const summary = {
      dataRows: raw.length, items: 0, groups: 0, mergedContinuationRows: 0, skippedRows: skipped,
      rowsWithErrors: 0, rowsWithWarnings: 0, matchedByCode: 0, matchedByName: 0, proposedNew: 0, withPurchasePrice: 0,
    };
    const records = rows.map((r) => {
      let matchedMaterialId: string | null = null;
      let matchReason: string | null = null;
      let decision: ImportRowDecision = 'SKIP';
      if (!r.isGroup) {
        const code = r.parsed.materialCode?.toUpperCase();
        if (code && codeMap.has(code)) {
          matchedMaterialId = codeMap.get(code)!;
          matchReason = 'Trùng mã vật tư';
        } else {
          const n = normalizeVi(r.parsed.name);
          const cands = byName.filter((m) => m.normalizedName === n);
          const exact = cands.find((m) => normalizeVi(m.model) === normalizeVi(r.parsed.model)) ?? (r.parsed.model ? undefined : cands[0]);
          const hit = exact ?? cands[0];
          if (hit) {
            matchedMaterialId = hit.id;
            matchReason = exact ? 'Trùng tên (và model)' : 'Trùng tên, khác model – cần kiểm tra';
          }
        }
        if (r.parsed.unitCode && !unitCodes.has(r.parsed.unitCode)) {
          r.warnings.push({ field: 'unit', message: `Đơn vị "${r.parsed.unit}" chưa có trong danh mục – sẽ được tạo khi xác nhận` });
        }
        if (matchedMaterialId) {
          if (matchReason === 'Trùng mã vật tư') summary.matchedByCode++;
          else summary.matchedByName++;
        }
        decision = r.errors.length ? 'SKIP' : matchedMaterialId ? 'LINK_EXISTING' : 'CREATE_NEW';
        if (decision === 'CREATE_NEW') summary.proposedNew++;
        summary.items++;
        const pp = r.parsed.numbers.purchase_unit_price;
        if (pp && !new Prisma.Decimal(pp).isZero()) summary.withPurchasePrice++;
      } else {
        summary.groups++;
      }
      summary.mergedContinuationRows += r.mergedRows.length;
      if (r.errors.length) summary.rowsWithErrors++;
      if (r.warnings.length) summary.rowsWithWarnings++;
      return { r, matchedMaterialId, matchReason, decision };
    });

    const userId = await this.currentUser.getId();
    const batch = await this.prisma.$transaction(async (tx) => {
      const b = await tx.importBatch.create({
        data: {
          projectId: input.projectId, documentId: input.documentId, documentVersionNo: input.versionNo,
          fileName: version.originalFileName, sha256: version.sha256, sheetName: input.sheetName, headerRow: input.headerRow,
          dataStartRow: input.dataStartRow, dataEndRow: input.dataEndRow ?? null, columnMapping: mapping,
          options: { mergeContinuationRows: input.mergeContinuationRows, documentVersionId: version.id },
          summary: summary as unknown as Prisma.InputJsonValue, createdBy: userId,
        },
      });
      await tx.importRow.createMany({
        data: records.map(({ r, matchedMaterialId, matchReason, decision }) => ({
          batchId: b.id, rowNumber: r.rowNumber, mergedRows: r.mergedRows, lineNo: r.lineNo, parentLineNo: r.parentLineNo,
          isGroup: r.isGroup, raw: r.raw as unknown as Prisma.InputJsonValue, parsed: r.parsed as unknown as Prisma.InputJsonValue,
          errors: r.errors as unknown as Prisma.InputJsonValue, warnings: r.warnings as unknown as Prisma.InputJsonValue,
          matchedMaterialId, matchReason, decision,
        })),
      });
      await this.audit.log({
        entityType: 'import_batch', entityId: b.id, action: 'CREATE',
        after: { fileName: b.fileName, sheetName: b.sheetName, summary }, userId,
      }, tx);
      return b;
    });
    return this.get(batch.id);
  }

  async list(projectId?: string) {
    return this.prisma.importBatch.findMany({
      where: projectId ? { projectId } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true, projectId: true, documentId: true, documentVersionNo: true, fileName: true, sheetName: true,
        status: true, summary: true, createdAt: true, confirmedAt: true,
      },
    });
  }

  async get(id: string) {
    const b = await this.prisma.importBatch.findUnique({
      where: { id },
      include: { rows: { orderBy: { rowNumber: 'asc' } } },
    });
    if (!b) throw new NotFoundException('Không tìm thấy phiên import');
    const ids = [...new Set(b.rows.flatMap((r) => [r.matchedMaterialId, r.resultMaterialId]).filter((x): x is string => !!x))];
    const mats = ids.length
      ? await this.prisma.material.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, name: true, model: true, unit: true } })
      : [];
    const matMap = new Map(mats.map((m) => [m.id, m]));
    return {
      ...b,
      rows: b.rows.map((r) => ({
        ...r,
        matchedMaterial: r.matchedMaterialId ? matMap.get(r.matchedMaterialId) ?? null : null,
        resultMaterial: r.resultMaterialId ? matMap.get(r.resultMaterialId) ?? null : null,
      })),
    };
  }

  async cancel(id: string) {
    const userId = await this.currentUser.getId();
    const res = await this.prisma.importBatch.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'CANCELLED' } });
    if (res.count === 0) {
      await this.get(id);
      throw new ConflictException('Chỉ hủy được phiên import đang ở trạng thái nháp');
    }
    await this.audit.log({ entityType: 'import_batch', entityId: id, action: 'CANCEL', userId });
    return { id, status: 'CANCELLED' };
  }

  /**
   * Bước 2: người dùng xác nhận. Trong MỘT transaction:
   * - tạo vật tư mới / liên kết vật tư có sẵn (không ghi đè thông tin vật tư có sẵn),
   * - (tuỳ chọn) ghi đơn giá NHẬP thành báo giá NCC + lịch sử giá theo cơ sở giá vốn người dùng chọn,
   * - (tuỳ chọn) ghi giá thị trường / đã thầu / bán vào lịch sử dạng THAM KHẢO (không phải giá vốn).
   */
  async confirm(id: string, input: ImportConfirmInput) {
    const batch = await this.get(id);
    if (batch.status !== 'DRAFT') throw new ConflictException('Phiên import đã được xác nhận hoặc đã hủy');
    if (input.recordPurchasePrices && input.priceIncludesVat && !input.vatRate) {
      throw new BadRequestException('Giá nhập đã gồm VAT – cần nhập thuế suất VAT để tách giá chưa VAT');
    }
    if (input.categoryId && !(await this.prisma.materialCategory.findFirst({ where: { id: input.categoryId, deletedAt: null } }))) {
      throw new BadRequestException('Nhóm vật tư không tồn tại');
    }
    if (input.supplierId && !(await this.prisma.supplier.findFirst({ where: { id: input.supplierId, deletedAt: null } }))) {
      throw new BadRequestException('Nhà cung cấp không tồn tại');
    }
    const category = input.categoryId ? await this.prisma.materialCategory.findUnique({ where: { id: input.categoryId } }) : null;
    const decisions = new Map(input.decisions.map((d) => [d.rowNumber, d]));

    // Kiểm tra trước để báo lỗi rõ theo dòng, không làm dở dang
    const problems: string[] = [];
    const plan = batch.rows
      .filter((r) => !r.isGroup)
      .map((r) => {
        const d = decisions.get(r.rowNumber);
        const decision = d?.decision ?? r.decision;
        const materialId = decision === 'LINK_EXISTING' ? d?.materialId ?? r.matchedMaterialId : null;
        const parsed = r.parsed as unknown as Parsed;
        const errors = r.errors as unknown as RowIssue[];
        if (decision === 'CREATE_NEW') {
          if (!parsed.name) problems.push(`Dòng ${r.rowNumber}: thiếu tên – không tạo được vật tư`);
          if (!parsed.unit) problems.push(`Dòng ${r.rowNumber}: thiếu đơn vị tính – không tạo được vật tư`);
        }
        if (decision === 'LINK_EXISTING' && !materialId) problems.push(`Dòng ${r.rowNumber}: chọn vật tư để liên kết`);
        return { r, decision, materialId, parsed, errors };
      });
    const linkIds = [...new Set(plan.map((p) => p.materialId).filter((x): x is string => !!x))];
    const linked = await this.prisma.material.findMany({ where: { id: { in: linkIds }, deletedAt: null }, include: { unit: true } });
    const linkedMap = new Map(linked.map((m) => [m.id, m]));
    for (const p of plan) if (p.materialId && !linkedMap.has(p.materialId)) problems.push(`Dòng ${p.r.rowNumber}: vật tư liên kết không tồn tại`);
    for (const p of plan) {
      const code = p.parsed.materialCode?.toUpperCase();
      if (p.decision === 'CREATE_NEW' && code && !/^[A-Z0-9_.\-/]+$/.test(code)) {
        problems.push(`Dòng ${p.r.rowNumber}: mã vật tư "${code}" không hợp lệ`);
      }
    }
    if (problems.length) throw new BadRequestException({ message: problems.slice(0, 20).join('; '), problems });

    const userId = await this.currentUser.getId();
    const opts = batch.options as { documentVersionId?: string };
    const sourceText = (row: number) => `Import ${batch.fileName} / sheet "${batch.sheetName}" / dòng ${row}`;
    const quoteDate = input.quoteDate.slice(0, 10);
    const effective = new Date(`${quoteDate}T00:00:00Z`);

    const result = await this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.importBatch.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'CONFIRMED' } });
        if (locked.count === 0) throw new ConflictException('Phiên import đã được xác nhận hoặc đã hủy');
        const out = { created: 0, linked: 0, skipped: 0, unitsCreated: [] as string[], quotes: 0, references: 0, priceSkipped: [] as string[] };
        const unitCache = new Map<string, { id: string; code: string }>();
        const getUnit = async (name: string) => {
          const code = unitCode(name);
          if (unitCache.has(code)) return unitCache.get(code)!;
          let u = await tx.unit.findUnique({ where: { code } });
          if (!u) {
            u = await tx.unit.create({ data: { code, name: name.trim().slice(0, 50) } });
            out.unitsCreated.push(u.name);
            await this.audit.log({ entityType: 'unit', entityId: u.id, action: 'CREATE', after: u, userId }, tx);
          }
          unitCache.set(code, u);
          return u;
        };

        for (const p of plan) {
          const { r, parsed, errors } = p;
          if (p.decision === 'SKIP') {
            out.skipped++;
            await tx.importRow.update({ where: { id: r.id }, data: { decision: 'SKIP' } });
            continue;
          }
          let materialId: string;
          let materialUnitCode: string;
          if (p.decision === 'CREATE_NEW') {
            const unit = await getUnit(parsed.unit!);
            const code = parsed.materialCode?.toUpperCase();
            const m = await this.materials.createInTx(tx, {
              code: code && !(await tx.material.findUnique({ where: { code } })) ? code : undefined,
              name: parsed.name!, categoryId: input.categoryId, disciplineCode: category?.disciplineCode ?? undefined,
              brand: parsed.brand ?? undefined, model: parsed.model ?? undefined, specification: parsed.specification ?? undefined,
              origin: parsed.origin ?? undefined, unitId: unit.id, description: undefined, isActive: true,
            }, userId);
            await this.audit.log({ entityType: 'material', entityId: m.id, action: 'CREATE', after: { ...m, source: sourceText(r.rowNumber) }, userId }, tx);
            materialId = m.id;
            materialUnitCode = unit.code;
            out.created++;
          } else {
            const m = linkedMap.get(p.materialId!)!;
            materialId = m.id;
            materialUnitCode = m.unit.code;
            out.linked++;
          }
          const unitOk = !parsed.unitCode || parsed.unitCode === materialUnitCode;
          const badField = (f: string) => errors.some((e) => e.field === f);

          const pp = parsed.numbers.purchase_unit_price;
          if (input.recordPurchasePrices && pp && !new Prisma.Decimal(pp).isZero() && !badField('purchase_unit_price')) {
            if (!unitOk) {
              out.priceSkipped.push(`Dòng ${r.rowNumber}: đơn vị "${parsed.unit}" khác đơn vị vật tư – không ghi giá`);
            } else {
              await this.quotes.createInTx(tx, {
                materialId, supplierId: input.supplierId, quoteDate, purchasePrice: pp,
                priceIncludesVat: input.priceIncludesVat, vatRate: input.vatRate,
                shippingPerUnit: '0', shippingIncludedInPrice: input.costBasis === 'DELIVERED_SITE', costBasis: input.costBasis,
                quotedBrand: parsed.brand ?? undefined, quotedModel: parsed.model ?? undefined, quotedOrigin: parsed.origin ?? undefined,
                documentVersionId: opts.documentVersionId, note: sourceText(r.rowNumber),
              }, userId, { sourceType: 'IMPORT', importBatchId: id, historySource: sourceText(r.rowNumber) });
              out.quotes++;
            }
          }
          if (input.recordReferencePrices && unitOk) {
            for (const [role, priceType] of REFERENCE_ROLES) {
              const v = parsed.numbers[role];
              if (!v || new Prisma.Decimal(v).isZero() || badField(role)) continue;
              await tx.materialPriceHistory.create({
                data: {
                  materialId, priceType, unitPrice: new Prisma.Decimal(v), effectiveDate: effective,
                  source: sourceText(r.rowNumber), importBatchId: id, createdBy: userId,
                  note: 'Giá tham khảo từ file – không phải giá vốn',
                },
              });
              out.references++;
            }
          }
          await tx.importRow.update({ where: { id: r.id }, data: { decision: p.decision, resultMaterialId: materialId } });
        }
        const summary = { ...(batch.summary as Record<string, unknown>), result: out, confirmOptions: { ...input, decisions: undefined } };
        await tx.importBatch.update({
          where: { id },
          data: { confirmedBy: userId, confirmedAt: new Date(), summary: summary as unknown as Prisma.InputJsonValue },
        });
        await this.audit.log({ entityType: 'import_batch', entityId: id, action: 'CONFIRM', after: out, userId }, tx);
        return out;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    return { id, status: 'CONFIRMED', result };
  }
}
