import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { unitCode, type MaterialCategoryInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';

/** Danh mục nền: đơn vị tính, nhóm vật tư. */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  units() {
    return this.prisma.unit.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
  }

  async createUnit(name: string) {
    const code = unitCode(name);
    const existing = await this.prisma.unit.findUnique({ where: { code } });
    if (existing) throw new ConflictException(`Đơn vị "${existing.name}" đã tồn tại`);
    const userId = await this.currentUser.getId();
    const unit = await this.prisma.unit.create({ data: { code, name: name.trim() } });
    await this.audit.log({ entityType: 'unit', entityId: unit.id, action: 'CREATE', after: unit, userId });
    return unit;
  }

  /** Tìm đơn vị theo tên (không phân biệt hoa thường, dấu). */
  findUnitByName(name: string) {
    return this.prisma.unit.findUnique({ where: { code: unitCode(name) } });
  }

  categories() {
    return this.prisma.materialCategory.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      include: { _count: { select: { materials: { where: { deletedAt: null } } } } },
    });
  }

  async createCategory(input: MaterialCategoryInput) {
    if (input.parentId) {
      const parent = await this.prisma.materialCategory.findFirst({ where: { id: input.parentId, deletedAt: null } });
      if (!parent) throw new NotFoundException('Nhóm cha không tồn tại');
    }
    const userId = await this.currentUser.getId();
    const c = await this.prisma.materialCategory.create({ data: { ...input, code: input.code.toUpperCase() } });
    await this.audit.log({ entityType: 'material_category', entityId: c.id, action: 'CREATE', after: c, userId });
    return c;
  }
}
