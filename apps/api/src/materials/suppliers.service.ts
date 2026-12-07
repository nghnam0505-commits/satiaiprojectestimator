import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { SupplierInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { formatSupplierCode, nextSequence } from '../common/code-sequence';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  list(search?: string, includeInactive = false) {
    const where: Prisma.SupplierWhereInput = { deletedAt: null };
    if (!includeInactive) where.isActive = true;
    if (search?.trim()) {
      const s = search.trim();
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } }, { code: { contains: s, mode: 'insensitive' } },
        { taxCode: { contains: s } }, { phone: { contains: s } },
      ];
    }
    return this.prisma.supplier.findMany({
      where, orderBy: { name: 'asc' }, take: 500,
      include: { _count: { select: { quotes: { where: { isVoided: false } }, materials: true } } },
    });
  }

  async get(id: string) {
    const s = await this.prisma.supplier.findFirst({
      where: { id, deletedAt: null },
      include: {
        quotes: {
          orderBy: [{ quoteDate: 'desc' }, { createdAt: 'desc' }], take: 300,
          include: { material: { select: { id: true, code: true, name: true } }, unit: true },
        },
      },
    });
    if (!s) throw new NotFoundException('Không tìm thấy nhà cung cấp');
    return s;
  }

  async create(input: SupplierInput) {
    const userId = await this.currentUser.getId();
    if (input.taxCode) {
      const dup = await this.prisma.supplier.findFirst({ where: { taxCode: input.taxCode, deletedAt: null } });
      if (dup) throw new ConflictException(`Mã số thuế đã thuộc nhà cung cấp ${dup.code} – ${dup.name}`);
    }
    return this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'SUPPLIER');
      const s = await tx.supplier.create({ data: { ...data(input), code: formatSupplierCode(seq), createdBy: userId, updatedBy: userId } });
      await this.audit.log({ entityType: 'supplier', entityId: s.id, action: 'CREATE', after: s, userId }, tx);
      return s;
    });
  }

  async update(id: string, input: SupplierInput) {
    const before = await this.prisma.supplier.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy nhà cung cấp');
    const userId = await this.currentUser.getId();
    if (input.taxCode) {
      const dup = await this.prisma.supplier.findFirst({ where: { taxCode: input.taxCode, deletedAt: null, id: { not: id } } });
      if (dup) throw new ConflictException(`Mã số thuế đã thuộc nhà cung cấp ${dup.code} – ${dup.name}`);
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.supplier.update({ where: { id }, data: { ...data(input), updatedBy: userId } });
      await this.audit.log({ entityType: 'supplier', entityId: id, action: 'UPDATE', before, after: updated, userId }, tx);
      return updated;
    });
  }
}

function data(i: SupplierInput) {
  return {
    name: i.name, taxCode: i.taxCode ?? null, address: i.address ?? null, phone: i.phone ?? null, email: i.email ?? null,
    contactName: i.contactName ?? null, paymentTerms: i.paymentTerms ?? null, deliveryTerms: i.deliveryTerms ?? null,
    warrantyTerms: i.warrantyTerms ?? null, note: i.note ?? null, isActive: i.isActive ?? true,
  };
}
