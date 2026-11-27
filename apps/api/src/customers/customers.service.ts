import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ContactInput, CustomerInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { formatCustomerCode, nextSequence } from '../common/code-sequence';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  async list(search?: string) {
    const where: Prisma.CustomerWhereInput = { deletedAt: null };
    if (search?.trim()) {
      const q = search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { code: { contains: q, mode: 'insensitive' } },
        { taxCode: { contains: q } },
        { phone: { contains: q } },
      ];
    }
    return this.prisma.customer.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        contacts: { where: { deletedAt: null }, orderBy: [{ isPrimary: 'desc' }, { fullName: 'asc' }] },
        _count: { select: { projects: { where: { deletedAt: null } } } },
      },
      take: 500,
    });
  }

  async get(id: string) {
    const c = await this.prisma.customer.findFirst({
      where: { id, deletedAt: null },
      include: {
        contacts: { where: { deletedAt: null }, orderBy: [{ isPrimary: 'desc' }, { fullName: 'asc' }] },
        projects: { where: { deletedAt: null }, select: { id: true, code: true, name: true, status: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!c) throw new NotFoundException('Không tìm thấy khách hàng');
    return c;
  }

  async create(input: CustomerInput) {
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'CUSTOMER');
      const created = await tx.customer.create({
        data: { ...input, code: formatCustomerCode(seq), createdBy: userId, updatedBy: userId },
      });
      await this.audit.log({ entityType: 'customer', entityId: created.id, action: 'CREATE', after: created, userId }, tx);
      return created;
    });
  }

  async update(id: string, input: CustomerInput) {
    const userId = await this.currentUser.getId();
    const before = await this.get(id);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.customer.update({ where: { id }, data: { ...customerData(input), updatedBy: userId } });
      await this.audit.log({ entityType: 'customer', entityId: id, action: 'UPDATE', before: stripRelations(before), after: updated, userId }, tx);
      return updated;
    });
  }

  async remove(id: string) {
    const userId = await this.currentUser.getId();
    const c = await this.get(id);
    if (c.projects.length > 0) {
      throw new ConflictException(`Khách hàng đang gắn với ${c.projects.length} dự án, không thể xóa`);
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.customer.update({ where: { id }, data: { deletedAt: new Date(), updatedBy: userId } });
      await this.audit.log({ entityType: 'customer', entityId: id, action: 'SOFT_DELETE', before: stripRelations(c), userId }, tx);
      return { id, deleted: true };
    });
  }

  async addContact(customerId: string, input: ContactInput) {
    await this.get(customerId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.contact.updateMany({ where: { customerId }, data: { isPrimary: false } });
      }
      const contact = await tx.contact.create({ data: { ...input, customerId } });
      await this.audit.log({ entityType: 'contact', entityId: contact.id, action: 'CREATE', after: contact, userId }, tx);
      return contact;
    });
  }

  async updateContact(customerId: string, contactId: string, input: ContactInput) {
    const userId = await this.currentUser.getId();
    const before = await this.prisma.contact.findFirst({ where: { id: contactId, customerId, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy người liên hệ');
    return this.prisma.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.contact.updateMany({ where: { customerId, id: { not: contactId } }, data: { isPrimary: false } });
      }
      const updated = await tx.contact.update({ where: { id: contactId }, data: contactData(input) });
      await this.audit.log({ entityType: 'contact', entityId: contactId, action: 'UPDATE', before, after: updated, userId }, tx);
      return updated;
    });
  }

  async removeContact(customerId: string, contactId: string) {
    const userId = await this.currentUser.getId();
    const before = await this.prisma.contact.findFirst({ where: { id: contactId, customerId, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy người liên hệ');
    return this.prisma.$transaction(async (tx) => {
      await tx.contact.update({ where: { id: contactId }, data: { deletedAt: new Date() } });
      // Dự án đang tham chiếu người liên hệ này vẫn giữ liên kết lịch sử (soft delete).
      await this.audit.log({ entityType: 'contact', entityId: contactId, action: 'SOFT_DELETE', before, userId }, tx);
      return { id: contactId, deleted: true };
    });
  }
}

function stripRelations<T extends object>(o: T) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { contacts, projects, ...rest } = o as Record<string, unknown>;
  return rest;
}

/** PUT: trường không gửi được đặt null để người dùng có thể xóa trống. */
function customerData(i: CustomerInput) {
  return {
    name: i.name, customerType: i.customerType, taxCode: i.taxCode ?? null, address: i.address ?? null,
    phone: i.phone ?? null, email: i.email ?? null, note: i.note ?? null,
  };
}
function contactData(i: ContactInput) {
  return {
    fullName: i.fullName, position: i.position ?? null, phone: i.phone ?? null, email: i.email ?? null,
    isPrimary: i.isPrimary ?? false, note: i.note ?? null,
  };
}
