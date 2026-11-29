import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CalculationError, landedCost, type LandedCostResult } from '@sati/calculation-engine';
import type { SupplierQuoteInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';

type Tx = Prisma.TransactionClient;

export interface QuoteExtra {
  sourceType?: 'MANUAL' | 'IMPORT';
  importBatchId?: string;
  historySource?: string;
}

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  /** Tính thử giá vốn (không lưu) – để giao diện hiển thị cấu phần trước khi lưu. */
  preview(input: SupplierQuoteInput): LandedCostResult {
    return compute(input);
  }

  async create(input: SupplierQuoteInput) {
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const q = await this.createInTx(tx, input, userId);
      await this.audit.log({ entityType: 'supplier_quote', entityId: q.id, action: 'CREATE', after: q, userId }, tx);
      return q;
    });
  }

  /** Tạo báo giá + lịch sử giá PURCHASE + liên kết vật tư–NCC. Dùng chung cho import. */
  async createInTx(tx: Tx, input: SupplierQuoteInput, userId: string | null, extra: QuoteExtra = {}) {
    const material = await tx.material.findFirst({ where: { id: input.materialId, deletedAt: null } });
    if (!material) throw new NotFoundException('Không tìm thấy vật tư');
    if (input.supplierId && !(await tx.supplier.findFirst({ where: { id: input.supplierId, deletedAt: null } }))) {
      throw new BadRequestException('Nhà cung cấp không tồn tại');
    }
    const unitId = input.unitId ?? material.unitId;
    const factor = await this.conversionFactor(tx, unitId, material.unitId, material.id);
    const cost = compute(input);
    // Quy về đơn vị tính của vật tư: 1 [đơn vị báo giá] = factor [đơn vị vật tư]
    const unitCostInMaterialUnit = new Prisma.Decimal(cost.unitCost).div(factor).toDecimalPlaces(4);
    const quoteDate = new Date(`${input.quoteDate.slice(0, 10)}T00:00:00Z`);
    const q = await tx.supplierQuote.create({
      data: {
        materialId: material.id, supplierId: input.supplierId ?? null, unitId, quoteDate,
        validUntil: input.validUntil ? new Date(`${input.validUntil.slice(0, 10)}T00:00:00Z`) : null,
        purchasePrice: new Prisma.Decimal(input.purchasePrice), priceIncludesVat: input.priceIncludesVat,
        vatRate: input.vatRate != null ? new Prisma.Decimal(input.vatRate) : null,
        discountMode: input.discountMode ?? null,
        discountValue: input.discountValue != null ? new Prisma.Decimal(input.discountValue) : null,
        shippingPerUnit: new Prisma.Decimal(input.shippingPerUnit ?? '0'),
        shippingIncludedInPrice: input.shippingIncludedInPrice ?? false,
        costBasis: input.costBasis,
        unitCost: unitCostInMaterialUnit,
        costBreakdown: { ...cost, conversionFactor: factor.toString() } as unknown as Prisma.InputJsonValue,
        leadTimeDays: input.leadTimeDays ?? null, paymentTerms: input.paymentTerms ?? null, warrantyMonths: input.warrantyMonths ?? null,
        quotedBrand: input.quotedBrand ?? null, quotedModel: input.quotedModel ?? null, quotedOrigin: input.quotedOrigin ?? null,
        documentVersionId: input.documentVersionId ?? null, note: input.note ?? null,
        sourceType: extra.sourceType ?? 'MANUAL', importBatchId: extra.importBatchId ?? null, createdBy: userId,
      },
    });
    await tx.materialPriceHistory.create({
      data: {
        materialId: material.id, supplierQuoteId: q.id, priceType: 'PURCHASE',
        unitPrice: new Prisma.Decimal(input.purchasePrice), unitCost: unitCostInMaterialUnit, effectiveDate: quoteDate,
        source: extra.historySource ?? 'Báo giá nhà cung cấp', importBatchId: extra.importBatchId ?? null, createdBy: userId,
      },
    });
    if (input.supplierId) {
      await tx.materialSupplier.upsert({
        where: { materialId_supplierId: { materialId: material.id, supplierId: input.supplierId } },
        update: { leadTimeDays: input.leadTimeDays ?? undefined, warrantyMonths: input.warrantyMonths ?? undefined },
        create: { materialId: material.id, supplierId: input.supplierId, leadTimeDays: input.leadTimeDays ?? null, warrantyMonths: input.warrantyMonths ?? null },
      });
    }
    return q;
  }

  /** Hủy báo giá (không xóa, không sửa giá trị). Lịch sử giá giữ nguyên. */
  async void(id: string, reason: string) {
    const q = await this.prisma.supplierQuote.findUnique({ where: { id } });
    if (!q) throw new NotFoundException('Không tìm thấy báo giá');
    if (q.isVoided) throw new BadRequestException('Báo giá đã bị hủy trước đó');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.supplierQuote.update({ where: { id }, data: { isVoided: true, voidedReason: reason, voidedAt: new Date() } });
      await this.audit.log({ entityType: 'supplier_quote', entityId: id, action: 'VOID', before: { isVoided: false }, after: { isVoided: true, reason }, userId }, tx);
      return updated;
    });
  }

  private async conversionFactor(tx: Tx, fromUnitId: string, toUnitId: string, materialId: string) {
    if (fromUnitId === toUnitId) return new Prisma.Decimal(1);
    const conv = await tx.unitConversion.findFirst({
      where: { fromUnitId, toUnitId, OR: [{ materialId }, { materialId: null }] },
      orderBy: { materialId: { sort: 'asc', nulls: 'last' } },
    });
    if (!conv) throw new BadRequestException('Đơn vị báo giá khác đơn vị vật tư và chưa có hệ số quy đổi');
    return conv.factor;
  }
}

function compute(input: SupplierQuoteInput): LandedCostResult {
  try {
    return landedCost({
      purchasePrice: input.purchasePrice,
      priceIncludesVat: input.priceIncludesVat,
      vatRate: input.vatRate ?? null,
      discount: input.discountMode && input.discountValue != null ? { mode: input.discountMode, value: input.discountValue } : null,
      shippingPerUnit: input.shippingPerUnit ?? '0',
      shippingIncludedInPrice: input.shippingIncludedInPrice ?? false,
      basis: input.costBasis,
    });
  } catch (e) {
    if (e instanceof CalculationError) throw new BadRequestException(e.message);
    throw e;
  }
}
