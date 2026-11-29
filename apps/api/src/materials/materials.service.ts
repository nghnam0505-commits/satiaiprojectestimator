import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeVi, type MaterialInput, type PriceReferenceInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { formatMaterialCode, nextSequence } from '../common/code-sequence';

type Tx = Prisma.TransactionClient;

export interface MaterialListQuery {
  search?: string;
  categoryId?: string;
  disciplineCode?: string;
  supplierId?: string;
  priceStatus?: 'ALL' | 'MISSING' | 'HAS_PRICE' | 'EXPIRED';
  includeInactive?: boolean;
  page: number;
  pageSize: number;
}

@Injectable()
export class MaterialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  async list(q: MaterialListQuery) {
    const today = new Date(new Date().toISOString().slice(0, 10));
    const validQuote: Prisma.SupplierQuoteWhereInput = { isVoided: false };
    const where: Prisma.MaterialWhereInput = { deletedAt: null };
    const and: Prisma.MaterialWhereInput[] = [];
    if (!q.includeInactive) where.isActive = true;
    if (q.categoryId) where.categoryId = q.categoryId;
    if (q.disciplineCode) where.disciplineCode = q.disciplineCode;
    if (q.supplierId) and.push({ quotes: { some: { supplierId: q.supplierId, isVoided: false } } });
    if (q.priceStatus === 'MISSING') and.push({ quotes: { none: validQuote } });
    if (q.priceStatus === 'HAS_PRICE') and.push({ quotes: { some: validQuote } });
    if (q.priceStatus === 'EXPIRED') {
      and.push({ quotes: { some: validQuote } });
      and.push({ quotes: { none: { isVoided: false, OR: [{ validUntil: null }, { validUntil: { gte: today } }] } } });
    }
    if (q.search?.trim()) {
      const s = q.search.trim();
      and.push({
        OR: [
          { normalizedName: { contains: normalizeVi(s) } },
          { code: { contains: s, mode: 'insensitive' } },
          { model: { contains: s, mode: 'insensitive' } },
          { brand: { name: { contains: s, mode: 'insensitive' } } },
        ],
      });
    }
    if (and.length) where.AND = and;
    const [total, items] = await this.prisma.$transaction([
      this.prisma.material.count({ where }),
      this.prisma.material.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          unit: true,
          category: { select: { id: true, code: true, name: true } },
          brand: true,
          quotes: {
            where: validQuote,
            orderBy: [{ quoteDate: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            include: { supplier: { select: { id: true, name: true } } },
          },
          _count: { select: { suppliers: true } },
        },
      }),
    ]);
    return {
      total, page: q.page, pageSize: q.pageSize,
      items: items.map(({ quotes, ...m }) => ({ ...m, latestQuote: quotes[0] ?? null })),
    };
  }

  async get(id: string) {
    const m = await this.prisma.material.findFirst({
      where: { id, deletedAt: null },
      include: {
        unit: true, category: true, brand: true,
        quotes: { orderBy: [{ quoteDate: 'desc' }, { createdAt: 'desc' }], include: { supplier: true, unit: true } },
        priceHistory: { orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }], take: 500 },
        suppliers: { include: { supplier: true } },
      },
    });
    if (!m) throw new NotFoundException('Không tìm thấy vật tư');
    return m;
  }

  /** So sánh nhà cung cấp: báo giá hợp lệ mới nhất của từng NCC, sắp xếp theo giá vốn (Phần 6.5). */
  async compareSuppliers(id: string) {
    const m = await this.get(id);
    const today = new Date().toISOString().slice(0, 10);
    const latest = new Map<string, (typeof m.quotes)[number]>();
    for (const quote of m.quotes) {
      if (quote.isVoided) continue;
      const key = quote.supplierId ?? 'none';
      if (!latest.has(key)) latest.set(key, quote);
    }
    const rows = [...latest.values()]
      .map((q) => ({
        quoteId: q.id,
        supplier: q.supplier ? { id: q.supplier.id, code: q.supplier.code, name: q.supplier.name } : null,
        quoteDate: q.quoteDate, validUntil: q.validUntil,
        expired: !!q.validUntil && q.validUntil.toISOString().slice(0, 10) < today,
        unitCost: q.unitCost, purchasePrice: q.purchasePrice, costBasis: q.costBasis,
        brand: q.quotedBrand ?? m.brand?.name ?? null, model: q.quotedModel ?? m.model, origin: q.quotedOrigin ?? m.origin,
        leadTimeDays: q.leadTimeDays, paymentTerms: q.paymentTerms ?? q.supplier?.paymentTerms ?? null,
        warrantyMonths: q.warrantyMonths,
      }))
      .sort((a, b) => a.unitCost.comparedTo(b.unitCost));
    return { materialId: m.id, unit: m.unit.name, rows, note: 'Chỉ để so sánh – hệ thống không tự đặt hàng.' };
  }

  /** Vật tư có cùng tên chuẩn hóa (và cùng model nếu có) – dùng để chặn tạo trùng ngoài ý muốn. */
  findPossibleDuplicates(name: string, model?: string | null, excludeId?: string) {
    return this.prisma.material.findMany({
      where: {
        deletedAt: null,
        normalizedName: normalizeVi(name),
        ...(model ? { OR: [{ model: { equals: model, mode: 'insensitive' } }, { model: null }] } : {}),
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, code: true, name: true, model: true },
      take: 5,
    });
  }

  async create(input: MaterialInput, opts: { confirmDuplicate?: boolean } = {}) {
    if (!opts.confirmDuplicate) {
      const dups = await this.findPossibleDuplicates(input.name, input.model);
      if (dups.length) {
        throw new ConflictException({
          message: `Đã có vật tư trùng tên: ${dups.map((d) => `${d.code} – ${d.name}`).join('; ')}. Xác nhận nếu vẫn muốn tạo mới.`,
          duplicates: dups,
        });
      }
    }
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const m = await this.createInTx(tx, input, userId);
      await this.audit.log({ entityType: 'material', entityId: m.id, action: 'CREATE', after: m, userId }, tx);
      return m;
    });
  }

  /** Tạo vật tư trong transaction có sẵn (dùng chung cho import). */
  async createInTx(tx: Tx, input: MaterialInput, userId: string | null, importSource?: string) {
    await this.assertRefs(tx, input);
    let code = input.code?.toUpperCase();
    if (code) {
      if (await tx.material.findUnique({ where: { code } })) throw new ConflictException(`Mã vật tư ${code} đã tồn tại`);
    } else {
      do {
        code = formatMaterialCode(await nextSequence(tx, 'MATERIAL'));
      } while (await tx.material.findUnique({ where: { code } }));
    }
    const brandId = input.brand ? await this.brandId(tx, input.brand) : null;
    return tx.material.create({
      data: {
        code, name: input.name, normalizedName: normalizeVi(input.name), categoryId: input.categoryId ?? null,
        disciplineCode: input.disciplineCode ?? null, brandId, model: input.model ?? null, specification: input.specification ?? null,
        origin: input.origin ?? null, unitId: input.unitId, description: input.description ?? (importSource ? null : null),
        isActive: input.isActive ?? true, createdBy: userId, updatedBy: userId,
      },
    });
  }

  async update(id: string, input: MaterialInput) {
    const before = await this.prisma.material.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy vật tư');
    const userId = await this.currentUser.getId();
    const newCode = input.code?.toUpperCase() ?? before.code;
    if (newCode !== before.code && (await this.prisma.material.findUnique({ where: { code: newCode } }))) {
      throw new ConflictException(`Mã vật tư ${newCode} đã tồn tại`);
    }
    if (input.unitId !== before.unitId) {
      const quotes = await this.prisma.supplierQuote.count({ where: { materialId: id } });
      if (quotes > 0) throw new BadRequestException('Vật tư đã có báo giá – không đổi đơn vị tính (sẽ làm sai lịch sử giá). Hãy tạo vật tư mới.');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.assertRefs(tx, input);
      const brandId = input.brand ? await this.brandId(tx, input.brand) : null;
      const updated = await tx.material.update({
        where: { id },
        data: {
          code: newCode, name: input.name, normalizedName: normalizeVi(input.name), categoryId: input.categoryId ?? null,
          disciplineCode: input.disciplineCode ?? null, brandId, model: input.model ?? null, specification: input.specification ?? null,
          origin: input.origin ?? null, unitId: input.unitId, description: input.description ?? null, isActive: input.isActive ?? true,
          updatedBy: userId,
        },
      });
      await this.audit.log({ entityType: 'material', entityId: id, action: 'UPDATE', before, after: updated, userId }, tx);
      return updated;
    });
  }

  /** Ngừng sử dụng (không xóa) – giữ nguyên lịch sử giá. */
  async deactivate(id: string) {
    const before = await this.prisma.material.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy vật tư');
    const userId = await this.currentUser.getId();
    const updated = await this.prisma.material.update({ where: { id }, data: { isActive: false, updatedBy: userId } });
    await this.audit.log({ entityType: 'material', entityId: id, action: 'DEACTIVATE', before, after: updated, userId });
    return updated;
  }

  /** Ghi giá tham khảo (thị trường / đã thầu / bán) vào lịch sử – KHÔNG phải giá vốn. */
  async addPriceReference(id: string, input: PriceReferenceInput) {
    await this.get(id);
    const userId = await this.currentUser.getId();
    return this.prisma.materialPriceHistory.create({
      data: {
        materialId: id, priceType: input.priceType, unitPrice: new Prisma.Decimal(input.unitPrice),
        effectiveDate: new Date(`${input.effectiveDate.slice(0, 10)}T00:00:00Z`), source: input.source, note: input.note, createdBy: userId,
      },
    });
  }

  async brandId(tx: Tx, name: string) {
    const trimmed = name.trim();
    const existing = await tx.materialBrand.findFirst({ where: { name: { equals: trimmed, mode: 'insensitive' } } });
    if (existing) return existing.id;
    return (await tx.materialBrand.create({ data: { name: trimmed } })).id;
  }

  private async assertRefs(tx: Tx, input: MaterialInput) {
    if (!(await tx.unit.findUnique({ where: { id: input.unitId } }))) throw new BadRequestException('Đơn vị tính không tồn tại');
    if (input.categoryId && !(await tx.materialCategory.findFirst({ where: { id: input.categoryId, deletedAt: null } }))) {
      throw new BadRequestException('Nhóm vật tư không tồn tại');
    }
  }
}
