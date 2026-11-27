import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProjectStatus } from '@prisma/client';
import {
  canTransition, PROJECT_STATUS_LABELS,
  type ProjectInput, type ProjectListQuery, type ProjectStatusChangeInput,
} from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { formatProjectCode, nextSequence } from '../common/code-sequence';

const LIST_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  _count: { select: { documents: { where: { deletedAt: null } } } },
} satisfies Prisma.ProjectInclude;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  async list(q: ProjectListQuery) {
    const where = buildProjectWhere(q);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        include: LIST_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { total, page: q.page, pageSize: q.pageSize, items };
  }

  async get(id: string) {
    const p = await this.prisma.project.findFirst({
      where: { id, deletedAt: null },
      include: {
        customer: { select: { id: true, code: true, name: true } },
        contact: { select: { id: true, fullName: true, phone: true, email: true, position: true } },
        statusHistory: { orderBy: { changedAt: 'desc' } },
        _count: { select: { documents: { where: { deletedAt: null } } } },
      },
    });
    if (!p) throw new NotFoundException('Không tìm thấy dự án');
    return p;
  }

  async create(input: ProjectInput) {
    const userId = await this.currentUser.getId();
    await this.assertCustomerContact(input.customerId, input.contactId);
    return this.prisma.$transaction(async (tx) => {
      const year = new Date().getFullYear();
      const seq = await nextSequence(tx, `PROJECT-${year}`);
      const project = await tx.project.create({
        data: { ...toProjectData(input), code: formatProjectCode(year, seq), status: 'DRAFT', createdBy: userId, updatedBy: userId },
      });
      await tx.projectStatusHistory.create({
        data: { projectId: project.id, fromStatus: null, toStatus: 'DRAFT', note: 'Tạo dự án', changedBy: userId },
      });
      await this.audit.log({ entityType: 'project', entityId: project.id, action: 'CREATE', after: project, userId }, tx);
      return project;
    });
  }

  async update(id: string, input: ProjectInput) {
    const userId = await this.currentUser.getId();
    const before = await this.prisma.project.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy dự án');
    if (before.status === 'ARCHIVED') throw new BadRequestException('Dự án đang lưu trữ, hãy khôi phục trước khi sửa');
    await this.assertCustomerContact(input.customerId, input.contactId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.project.update({ where: { id }, data: { ...toProjectData(input), updatedBy: userId } });
      await this.audit.log({ entityType: 'project', entityId: id, action: 'UPDATE', before, after: updated, userId }, tx);
      return updated;
    });
  }

  async changeStatus(id: string, input: ProjectStatusChangeInput) {
    const userId = await this.currentUser.getId();
    const before = await this.prisma.project.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy dự án');
    if (before.status === input.status) throw new BadRequestException('Dự án đã ở trạng thái này');
    if (!canTransition(before.status, input.status)) {
      throw new BadRequestException(
        `Không thể chuyển từ "${PROJECT_STATUS_LABELS[before.status]}" sang "${PROJECT_STATUS_LABELS[input.status]}"`,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      // Khóa lạc quan: chỉ cập nhật nếu trạng thái chưa bị người khác đổi.
      const res = await tx.project.updateMany({
        where: { id, status: before.status },
        data: { status: input.status as ProjectStatus, updatedBy: userId },
      });
      if (res.count !== 1) throw new BadRequestException('Trạng thái dự án vừa thay đổi, vui lòng tải lại');
      await tx.projectStatusHistory.create({
        data: { projectId: id, fromStatus: before.status, toStatus: input.status, note: input.note, changedBy: userId },
      });
      await this.audit.log(
        { entityType: 'project', entityId: id, action: 'STATUS_CHANGE', before: { status: before.status }, after: { status: input.status, note: input.note }, userId },
        tx,
      );
      return tx.project.findUniqueOrThrow({ where: { id } });
    });
  }

  /** Xóa mềm – yêu cầu nhập đúng mã dự án để xác nhận. Tài liệu được giữ nguyên trên đĩa. */
  async remove(id: string, confirmCode: string | undefined) {
    const userId = await this.currentUser.getId();
    const before = await this.prisma.project.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy dự án');
    if (confirmCode !== before.code) {
      throw new BadRequestException('Mã xác nhận không khớp. Nhập đúng mã dự án để xác nhận xóa.');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id }, data: { deletedAt: new Date(), updatedBy: userId } });
      await this.audit.log({ entityType: 'project', entityId: id, action: 'SOFT_DELETE', before, userId }, tx);
      return { id, deleted: true };
    });
  }

  history(id: string) {
    return this.audit.list('project', id);
  }

  /** Danh sách giá trị đã dùng để gợi ý bộ lọc (nhóm dự án, người phụ trách, loại công trình). */
  async filterOptions() {
    const rows = await this.prisma.project.findMany({
      where: { deletedAt: null },
      select: { projectGroup: true, managerName: true, projectType: true },
      distinct: ['projectGroup', 'managerName', 'projectType'],
    });
    const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'vi'));
    return {
      projectGroups: uniq(rows.map((r) => r.projectGroup)),
      managers: uniq(rows.map((r) => r.managerName)),
      projectTypes: uniq(rows.map((r) => r.projectType)),
    };
  }

  private async assertCustomerContact(customerId?: string, contactId?: string) {
    if (contactId && !customerId) throw new BadRequestException('Chọn khách hàng trước khi chọn người liên hệ');
    if (customerId) {
      const c = await this.prisma.customer.findFirst({ where: { id: customerId, deletedAt: null } });
      if (!c) throw new BadRequestException('Khách hàng không tồn tại');
    }
    if (contactId) {
      const ct = await this.prisma.contact.findFirst({ where: { id: contactId, customerId, deletedAt: null } });
      if (!ct) throw new BadRequestException('Người liên hệ không thuộc khách hàng đã chọn');
    }
  }
}

/** Ánh xạ input → dữ liệu Prisma. Trường không gửi được đặt null (ngữ nghĩa PUT). */
export function toProjectData(i: ProjectInput) {
  return {
    name: i.name,
    customerId: i.customerId ?? null,
    contactId: i.contactId ?? null,
    location: i.location ?? null,
    siteAddress: i.siteAddress ?? null,
    projectType: i.projectType ?? null,
    projectGroup: i.projectGroup ?? null,
    areaM2: i.areaM2 != null ? new Prisma.Decimal(i.areaM2) : null,
    floors: i.floors ?? null,
    headcount: i.headcount ?? null,
    durationDays: i.durationDays ?? null,
    budgetVnd: i.budgetVnd != null ? new Prisma.Decimal(i.budgetVnd) : null,
    startDate: i.startDate ? new Date(`${i.startDate.slice(0, 10)}T00:00:00Z`) : null,
    expectedEndDate: i.expectedEndDate ? new Date(`${i.expectedEndDate.slice(0, 10)}T00:00:00Z`) : null,
    managerName: i.managerName ?? null,
    scopeOfWork: i.scopeOfWork ?? null,
    note: i.note ?? null,
  };
}

export function buildProjectWhere(q: Partial<ProjectListQuery>): Prisma.ProjectWhereInput {
  const where: Prisma.ProjectWhereInput = { deletedAt: null };
  const and: Prisma.ProjectWhereInput[] = [];
  if (q.status) where.status = q.status;
  else if (!q.includeArchived) where.status = { not: 'ARCHIVED' };
  if (q.customerId) where.customerId = q.customerId;
  if (q.projectGroup) where.projectGroup = q.projectGroup;
  if (q.managerName) where.managerName = q.managerName;
  if (q.from) and.push({ createdAt: { gte: new Date(`${q.from.slice(0, 10)}T00:00:00+07:00`) } });
  if (q.to) and.push({ createdAt: { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999+07:00`) } });
  if (q.search?.trim()) {
    const s = q.search.trim();
    and.push({
      OR: [
        { name: { contains: s, mode: 'insensitive' } },
        { code: { contains: s, mode: 'insensitive' } },
        { location: { contains: s, mode: 'insensitive' } },
        { siteAddress: { contains: s, mode: 'insensitive' } },
        { customer: { name: { contains: s, mode: 'insensitive' } } },
      ],
    });
  }
  if (and.length) where.AND = and;
  return where;
}
