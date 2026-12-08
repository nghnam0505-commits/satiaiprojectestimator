import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { LaborRateInput, NormInput, TaxRateInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';

/** Danh mục thuế suất VAT (không seed sẵn) và thư viện định mức (Phần 5.4). */
@Injectable()
export class RatesNormsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  // ───────── Thuế suất ─────────
  taxRates(includeInactive = false) {
    return this.prisma.taxRate.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: [{ kind: 'asc' }, { rate: 'asc' }, { code: 'asc' }] });
  }

  async createTaxRate(input: TaxRateInput) {
    const code = input.code.toUpperCase();
    if (await this.prisma.taxRate.findUnique({ where: { code } })) throw new ConflictException(`Mã thuế suất ${code} đã tồn tại`);
    const userId = await this.currentUser.getId();
    const t = await this.prisma.taxRate.create({ data: { ...input, code, rate: input.rate === null ? null : new Prisma.Decimal(input.rate), createdBy: userId } });
    await this.audit.log({ entityType: 'tax_rate', entityId: t.id, action: 'CREATE', after: t, userId });
    return t;
  }

  /** Thuế suất đã được dùng trong dự toán thì không đổi loại/tỷ lệ – chỉ đổi tên, ghi chú, ngừng dùng. */
  async updateTaxRate(id: string, input: TaxRateInput) {
    const before = await this.prisma.taxRate.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Không tìm thấy thuế suất');
    const used = (await this.prisma.taxRule.count({ where: { taxRateId: id } })) + (await this.prisma.estimateLineOverride.count({ where: { taxRateId: id } }));
    const rateChanged = before.kind !== input.kind || (before.rate?.toString() ?? null) !== (input.rate === null ? null : new Prisma.Decimal(input.rate).toString());
    if (used && rateChanged) throw new ConflictException('Thuế suất đã được dùng trong dự toán – không đổi loại/tỷ lệ. Hãy tạo thuế suất mới và ngừng dùng thuế suất cũ.');
    const code = input.code.toUpperCase();
    if (code !== before.code && (await this.prisma.taxRate.findUnique({ where: { code } }))) throw new ConflictException(`Mã thuế suất ${code} đã tồn tại`);
    const userId = await this.currentUser.getId();
    const t = await this.prisma.taxRate.update({ where: { id }, data: { ...input, code, rate: input.rate === null ? null : new Prisma.Decimal(input.rate) } });
    await this.audit.log({ entityType: 'tax_rate', entityId: id, action: 'UPDATE', before, after: t, userId });
    return t;
  }

  // ───────── Định mức ─────────
  norms(opts: { includeInactive?: boolean; confirmedOnly?: boolean } = {}) {
    return this.prisma.norm.findMany({
      where: { ...(opts.includeInactive ? {} : { isActive: true }), ...(opts.confirmedOnly ? { confirmedAt: { not: null } } : {}) },
      orderBy: [{ code: 'asc' }, { version: 'desc' }],
      include: { _count: { select: { boqItems: { where: { deletedAt: null } } } } },
    });
  }

  async createNorm(input: NormInput) {
    const code = input.code.toUpperCase();
    if (await this.prisma.norm.findFirst({ where: { code } })) throw new ConflictException(`Mã định mức ${code} đã tồn tại – dùng "Tạo phiên bản mới" để thay đổi`);
    const userId = await this.currentUser.getId();
    const n = await this.prisma.norm.create({ data: { ...input, code, value: new Prisma.Decimal(input.value), version: 1, createdBy: userId } });
    await this.audit.log({ entityType: 'norm', entityId: n.id, action: 'CREATE', after: n, userId });
    return n;
  }

  /** Sửa định mức = tạo phiên bản mới (chưa xác nhận); phiên bản cũ ngừng dùng nhưng vẫn giữ để truy vết BOQ. */
  async newNormVersion(id: string, input: NormInput) {
    const old = await this.prisma.norm.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('Không tìm thấy định mức');
    if (input.code.toUpperCase() !== old.code) throw new BadRequestException('Không đổi mã định mức khi tạo phiên bản mới');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const max = await tx.norm.aggregate({ where: { code: old.code }, _max: { version: true } });
      await tx.norm.updateMany({ where: { code: old.code }, data: { isActive: false } });
      const n = await tx.norm.create({ data: { ...input, code: old.code, value: new Prisma.Decimal(input.value), version: (max._max.version ?? 0) + 1, createdBy: userId } });
      await this.audit.log({ entityType: 'norm', entityId: n.id, action: 'NEW_VERSION', before: old, after: n, userId }, tx);
      return n;
    });
  }

  async confirmNorm(id: string, confirmedBy: string) {
    const n = await this.prisma.norm.findUnique({ where: { id } });
    if (!n) throw new NotFoundException('Không tìm thấy định mức');
    if (n.confirmedAt) throw new ConflictException('Định mức đã được xác nhận');
    const userId = await this.currentUser.getId();
    const u = await this.prisma.norm.update({ where: { id }, data: { confirmedBy, confirmedAt: new Date() } });
    await this.audit.log({ entityType: 'norm', entityId: id, action: 'CONFIRM', before: n, after: u, userId });
    return u;
  }

  async setNormActive(id: string, isActive: boolean) {
    const n = await this.prisma.norm.findUnique({ where: { id } });
    if (!n) throw new NotFoundException('Không tìm thấy định mức');
    const userId = await this.currentUser.getId();
    const u = await this.prisma.norm.update({ where: { id }, data: { isActive } });
    await this.audit.log({ entityType: 'norm', entityId: id, action: isActive ? 'ACTIVATE' : 'DEACTIVATE', before: n, after: u, userId });
    return u;
  }

  // ───────── Đơn giá nhân công (Sprint 7) ─────────
  laborRates(opts: { includeInactive?: boolean; confirmedOnly?: boolean } = {}) {
    return this.prisma.laborRate.findMany({
      where: { ...(opts.includeInactive ? {} : { isActive: true }), ...(opts.confirmedOnly ? { confirmedAt: { not: null } } : {}) },
      orderBy: [{ code: 'asc' }, { version: 'desc' }],
      include: { _count: { select: { boqItems: { where: { deletedAt: null } } } } },
    });
  }

  private laborData(input: LaborRateInput) {
    return {
      name: input.name, trade: input.trade ?? null, unit: input.unit, rate: new Prisma.Decimal(input.rate), referenceSource: input.referenceSource,
      effectiveFrom: input.effectiveFrom ? new Date(`${input.effectiveFrom}T00:00:00Z`) : null, scope: input.scope ?? null, note: input.note ?? null,
    };
  }

  async createLaborRate(input: LaborRateInput) {
    const code = input.code.toUpperCase();
    if (await this.prisma.laborRate.findFirst({ where: { code } })) throw new ConflictException(`Mã đơn giá ${code} đã tồn tại – dùng "Tạo phiên bản mới" để đổi đơn giá`);
    const userId = await this.currentUser.getId();
    const r = await this.prisma.laborRate.create({ data: { ...this.laborData(input), code, version: 1, createdBy: userId } });
    await this.audit.log({ entityType: 'labor_rate', entityId: r.id, action: 'CREATE', after: r, userId });
    return r;
  }

  /** Đổi đơn giá = phiên bản mới (chưa xác nhận); phiên bản cũ ngừng dùng nhưng giữ nguyên để truy vết BOQ/dự toán cũ. */
  async newLaborRateVersion(id: string, input: LaborRateInput) {
    const old = await this.prisma.laborRate.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('Không tìm thấy đơn giá nhân công');
    if (input.code.toUpperCase() !== old.code) throw new BadRequestException('Không đổi mã khi tạo phiên bản mới');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const max = await tx.laborRate.aggregate({ where: { code: old.code }, _max: { version: true } });
      await tx.laborRate.updateMany({ where: { code: old.code, isActive: true }, data: { isActive: false } });
      const r = await tx.laborRate.create({ data: { ...this.laborData(input), code: old.code, version: (max._max.version ?? 0) + 1, createdBy: userId } });
      await this.audit.log({ entityType: 'labor_rate', entityId: r.id, action: 'NEW_VERSION', before: old, after: r, userId }, tx);
      return r;
    });
  }

  async confirmLaborRate(id: string, confirmedBy: string) {
    const r = await this.prisma.laborRate.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Không tìm thấy đơn giá nhân công');
    if (r.confirmedAt) throw new ConflictException('Đơn giá đã được xác nhận');
    if (!r.isActive) throw new ConflictException('Phiên bản đã ngừng dùng – không xác nhận được');
    const userId = await this.currentUser.getId();
    const u = await this.prisma.laborRate.update({ where: { id }, data: { confirmedBy, confirmedAt: new Date() } });
    await this.audit.log({ entityType: 'labor_rate', entityId: id, action: 'CONFIRM', before: r, after: u, userId });
    return u;
  }

  async deactivateLaborRate(id: string) {
    const r = await this.prisma.laborRate.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Không tìm thấy đơn giá nhân công');
    const userId = await this.currentUser.getId();
    const u = await this.prisma.laborRate.update({ where: { id }, data: { isActive: false } });
    await this.audit.log({ entityType: 'labor_rate', entityId: id, action: 'DEACTIVATE', before: r, after: u, userId });
    return u;
  }
}
