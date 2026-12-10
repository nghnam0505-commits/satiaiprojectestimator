import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type BoqItem } from '@prisma/client';
import { boqLineCost, CalculationError, evaluateQuantity, summarizeBoq, type QuantityFormulaType } from '@sati/calculation-engine';
import {
  unitCode,
  type BoqCategoryInput, type BoqFromImportInput, type BoqItemInput, type BoqItemPatchInput, type BoqPasteInput, type DisciplineInput,
} from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';

type Tx = Prisma.TransactionClient;
/** Nguồn gốc dòng BOQ được người dùng duyệt từ AI / phương án thiết kế */
export interface ItemOrigin {
  sourceType: 'AI_SUGGESTION' | 'DESIGN' | 'DRAWING';
  reference: string;
  method: string;
  note: string | null;
  /** Chi tiết nguồn bản vẽ (Sprint 8) – file, phiên bản, layer, kết quả phân tích CAD */
  drawing?: { documentId: string; documentVersionNo: number; fileName: string; layer: string | null; cadAnalysisId: string };
  afterCreate: (tx: Tx, itemIds: string[], userId: string | null) => Promise<void>;
}
const LOCKED = 'Dòng đã duyệt bị khóa – cần mở khóa (có lý do) trước khi sửa hoặc xóa';

function calc<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof CalculationError) throw new BadRequestException(e.message);
    throw e;
  }
}
const dec = (v: string | null | undefined) => (v === null || v === undefined || v === '' ? null : new Prisma.Decimal(v));
const today = () => new Date(new Date().toISOString().slice(0, 10));

@Injectable()
export class BoqService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  // ───────── Bộ môn ─────────
  disciplines() {
    return this.prisma.discipline.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async createDiscipline(input: DisciplineInput) {
    const code = input.code.toUpperCase();
    if (await this.prisma.discipline.findUnique({ where: { code } })) throw new ConflictException(`Bộ môn ${code} đã tồn tại`);
    const max = await this.prisma.discipline.aggregate({ _max: { sortOrder: true } });
    const userId = await this.currentUser.getId();
    const d = await this.prisma.discipline.create({ data: { code, name: input.name, sortOrder: (max._max.sortOrder ?? 0) + 10 } });
    await this.audit.log({ entityType: 'discipline', entityId: d.id, action: 'CREATE', after: d, userId });
    return d;
  }

  // ───────── BOQ ─────────
  async listSheets() {
    const sheets = await this.prisma.boqSheet.findMany({
      where: { project: { deletedAt: null } },
      orderBy: { updatedAt: 'desc' },
      include: { project: { select: { id: true, code: true, name: true, status: true } }, _count: { select: { items: { where: { deletedAt: null } } } } },
    });
    const totals = await this.prisma.boqItem.groupBy({ by: ['sheetId'], where: { deletedAt: null }, _sum: { costAmount: true } });
    const t = new Map(totals.map((x) => [x.sheetId, x._sum.costAmount?.toString() ?? '0']));
    return sheets.map((s) => ({ ...s, totalCost: t.get(s.id) ?? '0' }));
  }

  async createSheet(projectId: string, name?: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, deletedAt: null } });
    if (!project) throw new NotFoundException('Không tìm thấy dự án');
    if (await this.prisma.boqSheet.findUnique({ where: { projectId } })) throw new ConflictException('Dự án đã có BOQ');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const s = await tx.boqSheet.create({ data: { projectId, name: name ?? `BOQ – ${project.name}`.slice(0, 255), createdBy: userId, updatedBy: userId } });
      await this.audit.log({ entityType: 'boq_sheet', entityId: s.id, action: 'CREATE', after: s, userId }, tx);
      return s;
    });
  }

  private async sheetByProject(projectId: string) {
    const s = await this.prisma.boqSheet.findUnique({ where: { projectId } });
    if (!s) throw new NotFoundException('Dự án chưa có BOQ');
    return s;
  }

  async getSheet(projectId: string) {
    const sheet = await this.prisma.boqSheet.findUnique({
      where: { projectId },
      include: {
        project: { select: { id: true, code: true, name: true, status: true } },
        categories: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }], include: { discipline: true } },
        items: {
          where: { deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
          include: { sources: { orderBy: { createdAt: 'asc' } }, material: { select: { id: true, code: true, name: true, unit: { select: { name: true } } } }, norm: { select: { id: true, code: true, version: true, name: true, unit: true, baseUnit: true } }, laborRate: { select: { id: true, code: true, version: true, name: true, unit: true, rate: true } } },
        },
        revisions: { orderBy: { revisionNo: 'desc' }, select: { id: true, revisionNo: true, note: true, totalCost: true, itemCount: true, createdAt: true } },
      },
    });
    if (!sheet) throw new NotFoundException('Dự án chưa có BOQ');
    const catDisc = new Map(sheet.categories.map((c) => [c.id, c.disciplineId]));
    const summary = summarizeBoq(
      sheet.items.map((i) => ({
        disciplineId: catDisc.get(i.categoryId) ?? '', categoryId: i.categoryId,
        quantity: i.quantity?.toString() ?? null, unitCost: i.unitCost?.toString() ?? null,
      })),
    );
    const lastRev = sheet.revisions[0];
    return { ...sheet, summary, hasUnsavedChanges: !lastRev || sheet.updatedAt > lastRev.createdAt };
  }

  // ───────── Nhóm ─────────
  async createCategory(projectId: string, input: BoqCategoryInput) {
    const sheet = await this.sheetByProject(projectId);
    const disc = await this.prisma.discipline.findUnique({ where: { id: input.disciplineId } });
    if (!disc) throw new BadRequestException('Bộ môn không tồn tại');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const count = await tx.boqCategory.count({ where: { sheetId: sheet.id, disciplineId: disc.id } });
      const c = await tx.boqCategory.create({
        data: { sheetId: sheet.id, disciplineId: disc.id, name: input.name, code: `${disc.code}.${String(count + 1).padStart(2, '0')}`, sortOrder: disc.sortOrder * 1000 + count + 1 },
      });
      await this.touch(tx, sheet.id, userId);
      await this.audit.log({ entityType: 'boq_category', entityId: c.id, action: 'CREATE', after: c, userId }, tx);
      return c;
    });
  }

  async renameCategory(projectId: string, categoryId: string, name: string) {
    const sheet = await this.sheetByProject(projectId);
    const c = await this.prisma.boqCategory.findFirst({ where: { id: categoryId, sheetId: sheet.id, deletedAt: null } });
    if (!c) throw new NotFoundException('Không tìm thấy nhóm');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const u = await tx.boqCategory.update({ where: { id: categoryId }, data: { name } });
      await this.touch(tx, sheet.id, userId);
      await this.audit.log({ entityType: 'boq_category', entityId: c.id, action: 'UPDATE', before: c, after: u, userId }, tx);
      return u;
    });
  }

  async deleteCategory(projectId: string, categoryId: string) {
    const sheet = await this.sheetByProject(projectId);
    const c = await this.prisma.boqCategory.findFirst({ where: { id: categoryId, sheetId: sheet.id, deletedAt: null } });
    if (!c) throw new NotFoundException('Không tìm thấy nhóm');
    if (await this.prisma.boqItem.count({ where: { categoryId, deletedAt: null } })) throw new ConflictException('Nhóm còn dòng BOQ – xóa hoặc chuyển các dòng trước');
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await tx.boqCategory.update({ where: { id: categoryId }, data: { deletedAt: new Date() } });
      await this.touch(tx, sheet.id, userId);
      await this.audit.log({ entityType: 'boq_category', entityId: c.id, action: 'SOFT_DELETE', before: c, userId }, tx);
    });
    return { id: categoryId, deleted: true };
  }

  // ───────── Dòng BOQ ─────────
  /**
   * `origin`: dòng tạo từ đề xuất AI / phương án thiết kế đã được người dùng duyệt – ghi nguồn tương ứng và chạy `afterCreate` trong cùng giao dịch.
   */
  async createItem(projectId: string, input: BoqItemInput, origin?: ItemOrigin) {
    const sheet = await this.sheetByProject(projectId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const item = await this.insertItem(tx, sheet.id, input, userId, origin);
      if (origin) await origin.afterCreate(tx, [item.id], userId);
      await this.touch(tx, sheet.id, userId);
      return item;
    });
  }

  /** Tạo nhiều dòng trong MỘT giao dịch (chuyển phương án thiết kế sang BOQ) – lỗi một dòng thì không dòng nào được tạo. */
  async createItemsBatch(projectId: string, inputs: { input: BoqItemInput; note: string | null; reference?: string; drawing?: ItemOrigin['drawing'] }[], origin: ItemOrigin) {
    const sheet = await this.sheetByProject(projectId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const items: BoqItem[] = [];
      for (const { input, note, reference, drawing } of inputs) items.push(await this.insertItem(tx, sheet.id, input, userId, { ...origin, note, reference: reference ?? origin.reference, drawing: drawing ?? origin.drawing }));
      await origin.afterCreate(tx, items.map((i) => i.id), userId);
      await this.touch(tx, sheet.id, userId);
      return items;
    });
  }

  private async insertItem(tx: Tx, sheetId: string, input: BoqItemInput, userId: string | null, origin?: Omit<ItemOrigin, 'afterCreate'>) {
    await this.assertCategory(tx, sheetId, input.categoryId);
    const data = await this.buildItemData(tx, input);
    const code = await this.nextCode(tx, sheetId);
    const item = await tx.boqItem.create({
      data: { ...data, sheetId, code, sourceType: origin ? origin.sourceType : input.formulaType === 'DRAWING' ? 'DRAWING' : 'MANUAL', sortOrder: await this.nextSort(tx, input.categoryId), createdBy: userId, updatedBy: userId },
    });
    if (input.formulaType === 'DRAWING' && !origin?.drawing) {
      await tx.boqItemSource.create({ data: { itemId: item.id, sourceType: 'DRAWING', reference: input.drawingRef, method: 'Người dùng đo/đếm trên bản vẽ', verificationStatus: 'USER_ENTERED', createdBy: userId } });
    }
    if (origin) {
      const d = origin.drawing;
      await tx.boqItemSource.create({
        data: {
          itemId: item.id, sourceType: origin.sourceType, reference: origin.reference.slice(0, 255), method: origin.method, verificationStatus: 'USER_CONFIRMED',
          note: origin.note?.slice(0, 1000) ?? null, createdBy: userId,
          ...(d ? { documentId: d.documentId, documentVersionNo: d.documentVersionNo, fileName: d.fileName.slice(0, 255), layer: d.layer?.slice(0, 100) ?? null, cadAnalysisId: d.cadAnalysisId } : {}),
        },
      });
    }
    await this.audit.log({ entityType: 'boq_item', entityId: item.id, action: 'CREATE', after: item, userId }, tx);
    return item;
  }

  async updateItem(projectId: string, itemId: string, input: BoqItemInput) {
    const sheet = await this.sheetByProject(projectId);
    const before = await this.getItem(sheet.id, itemId);
    if (before.status === 'APPROVED') throw new ConflictException(LOCKED);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      await this.assertCategory(tx, sheet.id, input.categoryId);
      const data = await this.buildItemData(tx, input);
      const item = await tx.boqItem.update({ where: { id: itemId }, data: { ...data, updatedBy: userId } });
      if (input.formulaType === 'DRAWING' && input.drawingRef) {
        const exists = await tx.boqItemSource.findFirst({ where: { itemId, sourceType: 'DRAWING', reference: input.drawingRef } });
        if (!exists) {
          await tx.boqItemSource.create({ data: { itemId, sourceType: 'DRAWING', reference: input.drawingRef, method: 'Người dùng đo/đếm trên bản vẽ', verificationStatus: 'USER_ENTERED', createdBy: userId } });
        }
      }
      await this.touch(tx, sheet.id, userId);
      await this.audit.log({ entityType: 'boq_item', entityId: itemId, action: 'UPDATE', before, after: item, userId }, tx);
      return item;
    });
  }

  /** Sửa nhanh trên bảng. Sửa số lượng trực tiếp → công thức chuyển về "nhập thủ công". */
  async patchItem(projectId: string, itemId: string, input: BoqItemPatchInput) {
    const sheet = await this.sheetByProject(projectId);
    const before = await this.getItem(sheet.id, itemId);
    if (before.status === 'APPROVED') throw new ConflictException(LOCKED);
    if (before.updatedAt.toISOString() !== new Date(input.expectedUpdatedAt).toISOString()) {
      throw new ConflictException('Dòng đã được sửa ở nơi khác – tải lại dữ liệu trước khi sửa tiếp');
    }
    const data: Prisma.BoqItemUncheckedUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if ('unitName' in input) {
      data.unitName = input.unitName ?? null;
      if ((before.costSource === 'LIBRARY_QUOTE' || before.costSource === 'LABOR_RATE') && unitCode(input.unitName ?? '') !== unitCode(before.unitName ?? '')) {
        throw new BadRequestException('Dòng đang lấy giá theo thư viện – không đổi đơn vị tính tại đây');
      }
    }
    if (input.itemType) data.itemType = input.itemType;
    if ('note' in input) data.note = input.note ?? null;
    let quantity = before.quantity?.toString() ?? null;
    let unitCost = before.unitCost?.toString() ?? null;
    if (input.quantity !== undefined) {
      quantity = input.quantity === '' ? null : calc(() => evaluateQuantity({ type: 'MANUAL', params: { quantity: input.quantity } }).quantity);
      Object.assign(data, { quantity: dec(quantity), formulaType: 'MANUAL', formulaParams: quantity ? { quantity } : {}, factor: null, factorConfirmed: false, formulaText: null, normId: null });
    }
    if (input.unitCost !== undefined) {
      if (input.unitCost === '') {
        unitCost = null;
        Object.assign(data, { unitCost: null, costSource: 'NONE', supplierQuoteId: null, laborRateId: null, costNote: null });
      } else {
        const note = input.costNote ?? (before.costSource === 'MANUAL' ? before.costNote : null);
        if (!note) throw new BadRequestException('Ghi nguồn của giá vốn nhập tay (cột Nguồn giá)');
        unitCost = new Prisma.Decimal(input.unitCost).toDecimalPlaces(4).toString();
        if (new Prisma.Decimal(unitCost).isNegative()) throw new BadRequestException('Giá vốn không được âm');
        Object.assign(data, { unitCost: dec(unitCost), costSource: 'MANUAL', supplierQuoteId: null, laborRateId: null, costNote: note });
      }
    } else if ('costNote' in input && before.costSource === 'MANUAL') {
      if (!input.costNote) throw new BadRequestException('Ghi nguồn của giá vốn nhập tay');
      data.costNote = input.costNote;
    }
    data.costAmount = dec(calc(() => boqLineCost(quantity, unitCost)));
    const userId = await this.currentUser.getId();
    data.updatedBy = userId;
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.boqItem.update({ where: { id: itemId }, data });
      await this.touch(tx, sheet.id, userId);
      await this.audit.log({ entityType: 'boq_item', entityId: itemId, action: 'UPDATE', before, after: item, userId }, tx);
      return item;
    });
  }

  async deleteItems(projectId: string, itemIds: string[]) {
    const sheet = await this.sheetByProject(projectId);
    const items = await this.prisma.boqItem.findMany({ where: { id: { in: itemIds }, sheetId: sheet.id, deletedAt: null } });
    if (items.length !== itemIds.length) throw new NotFoundException('Có dòng BOQ không tồn tại');
    if (items.some((i) => i.status === 'APPROVED')) throw new ConflictException(LOCKED);
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await tx.boqItem.updateMany({ where: { id: { in: itemIds } }, data: { deletedAt: new Date(), updatedBy: userId } });
      for (const i of items) await this.audit.log({ entityType: 'boq_item', entityId: i.id, action: 'SOFT_DELETE', before: i, userId }, tx);
      await this.touch(tx, sheet.id, userId);
    });
    return { deleted: items.length };
  }

  /** Dán nhiều dòng từ Excel (TSV) vào một nhóm. */
  async paste(projectId: string, input: BoqPasteInput) {
    const sheet = await this.sheetByProject(projectId);
    if (input.rows.some((r) => r.unitCost) && !input.costNote) throw new BadRequestException('Các dòng có giá vốn – ghi nguồn giá vốn');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      await this.assertCategory(tx, sheet.id, input.categoryId);
      let sort = await this.nextSort(tx, input.categoryId);
      const created: BoqItem[] = [];
      for (const r of input.rows) {
        const quantity = r.quantity ? calc(() => evaluateQuantity({ type: 'MANUAL', params: { quantity: r.quantity } }).quantity) : null;
        const unitCost = r.unitCost ? new Prisma.Decimal(r.unitCost).toDecimalPlaces(4).toString() : null;
        const item = await tx.boqItem.create({
          data: {
            sheetId: sheet.id, categoryId: input.categoryId, code: await this.nextCode(tx, sheet.id), itemType: input.itemType,
            name: r.name, brand: r.brand ?? null, model: r.model ?? null, origin: r.origin ?? null, unitName: r.unitName ?? null, note: r.note ?? null,
            quantity: dec(quantity), formulaType: 'MANUAL', formulaParams: quantity ? { quantity } : {},
            unitCost: dec(unitCost), costSource: unitCost ? 'MANUAL' : 'NONE', costNote: unitCost ? input.costNote : null,
            costAmount: dec(calc(() => boqLineCost(quantity, unitCost))), sortOrder: sort++, createdBy: userId, updatedBy: userId,
          },
        });
        created.push(item);
      }
      await this.touch(tx, sheet.id, userId);
      await this.audit.log({ entityType: 'boq_sheet', entityId: sheet.id, action: 'PASTE_ROWS', after: { count: created.length }, userId }, tx);
      return { created: created.length };
    });
  }

  /** Cập nhật giá vốn từ báo giá mới nhất trong thư viện cho các dòng chưa duyệt đang lấy giá thư viện. */
  async refreshLibraryCosts(projectId: string) {
    const sheet = await this.sheetByProject(projectId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const items = await tx.boqItem.findMany({ where: { sheetId: sheet.id, deletedAt: null, status: 'DRAFT', costSource: 'LIBRARY_QUOTE', materialId: { not: null } } });
      let changed = 0;
      const missing: string[] = [];
      for (const i of items) {
        const q = await this.bestQuote(tx, i.materialId!);
        if (!q) {
          missing.push(i.code);
          continue;
        }
        if (q.id === i.supplierQuoteId) continue;
        await tx.boqItem.update({
          where: { id: i.id },
          data: { unitCost: q.unitCost, supplierQuoteId: q.id, costNote: quoteNote(q), costAmount: dec(boqLineCost(i.quantity?.toString() ?? null, q.unitCost.toString())), updatedBy: userId },
        });
        changed++;
      }
      // Đơn giá nhân công: chuyển sang phiên bản đang dùng + đã xác nhận mới nhất của cùng mã (cùng đơn vị)
      const labor = await tx.boqItem.findMany({ where: { sheetId: sheet.id, deletedAt: null, status: 'DRAFT', costSource: 'LABOR_RATE', laborRateId: { not: null } }, include: { laborRate: true } });
      for (const i of labor) {
        const latest = await tx.laborRate.findFirst({ where: { code: i.laborRate!.code, isActive: true, confirmedAt: { not: null } }, orderBy: { version: 'desc' } });
        if (!latest || unitCode(latest.unit) !== unitCode(i.laborRate!.unit)) {
          missing.push(i.code);
          continue;
        }
        if (latest.id === i.laborRateId) continue;
        await tx.boqItem.update({
          where: { id: i.id },
          data: { unitCost: latest.rate, laborRateId: latest.id, costNote: laborNote(latest), costAmount: dec(boqLineCost(i.quantity?.toString() ?? null, latest.rate.toString())), updatedBy: userId },
        });
        changed++;
      }
      if (changed) await this.touch(tx, sheet.id, userId);
      await this.audit.log({ entityType: 'boq_sheet', entityId: sheet.id, action: 'REFRESH_COSTS', after: { changed, missing }, userId }, tx);
      return { checked: items.length + labor.length, changed, missing };
    });
  }

  // ───────── Duyệt / khóa ─────────
  async approve(projectId: string, itemIds: string[], note?: string) {
    const sheet = await this.sheetByProject(projectId);
    const items = await this.prisma.boqItem.findMany({ where: { id: { in: itemIds }, sheetId: sheet.id, deletedAt: null } });
    if (items.length !== itemIds.length) throw new NotFoundException('Có dòng BOQ không tồn tại');
    const noQty = items.filter((i) => i.quantity === null).map((i) => i.code);
    if (noQty.length) throw new BadRequestException(`Chưa duyệt được dòng chưa có khối lượng: ${noQty.join(', ')}`);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const todo = items.filter((i) => i.status !== 'APPROVED');
      await tx.boqItem.updateMany({ where: { id: { in: todo.map((i) => i.id) } }, data: { status: 'APPROVED', approvedBy: userId, approvedAt: new Date() } });
      await tx.boqApproval.createMany({ data: todo.map((i) => ({ itemId: i.id, action: 'APPROVE', note: note ?? null, createdBy: userId })) });
      await this.touch(tx, sheet.id, userId);
      return { approved: todo.length };
    });
  }

  async unlock(projectId: string, itemIds: string[], reason: string) {
    const sheet = await this.sheetByProject(projectId);
    const items = await this.prisma.boqItem.findMany({ where: { id: { in: itemIds }, sheetId: sheet.id, deletedAt: null, status: 'APPROVED' } });
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      await tx.boqItem.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { status: 'DRAFT', approvedBy: null, approvedAt: null } });
      await tx.boqApproval.createMany({ data: items.map((i) => ({ itemId: i.id, action: 'UNLOCK', note: reason, createdBy: userId })) });
      await this.touch(tx, sheet.id, userId);
      return { unlocked: items.length };
    });
  }

  async itemHistory(projectId: string, itemId: string) {
    const sheet = await this.sheetByProject(projectId);
    const item = await this.getItem(sheet.id, itemId);
    const [approvals, audit] = await Promise.all([
      this.prisma.boqApproval.findMany({ where: { itemId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.auditLog.findMany({ where: { entityType: 'boq_item', entityId: itemId }, orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    const sources = await this.prisma.boqItemSource.findMany({ where: { itemId }, orderBy: { createdAt: 'asc' } });
    return { item, sources, approvals, audit };
  }

  // ───────── Phiên bản ─────────
  async createRevision(projectId: string, note?: string) {
    const full = await this.getSheet(projectId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.boqSheet.updateMany({ where: { id: full.id, version: full.version }, data: { currentRevisionNo: { increment: 1 } } });
      if (locked.count === 0) throw new ConflictException('BOQ vừa thay đổi – tải lại rồi lưu phiên bản');
      const revisionNo = full.currentRevisionNo + 1;
      const snapshot = {
        sheet: { id: full.id, name: full.name, project: full.project },
        categories: full.categories.map((c) => ({ id: c.id, code: c.code, name: c.name, discipline: { code: c.discipline.code, name: c.discipline.name } })),
        items: full.items.map(({ sources, material, norm, ...i }) => ({ ...i, material, norm, sources })),
        summary: full.summary,
      };
      const rev = await tx.boqRevision.create({
        data: {
          sheetId: full.id, revisionNo, note: note ?? null, snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue,
          totalCost: new Prisma.Decimal(full.summary.total.total), itemCount: full.items.length, createdBy: userId,
        },
      });
      await this.audit.log({ entityType: 'boq_revision', entityId: rev.id, action: 'CREATE', after: { revisionNo, totalCost: full.summary.total.total, note }, userId }, tx);
      return { id: rev.id, revisionNo, totalCost: rev.totalCost, itemCount: rev.itemCount, createdAt: rev.createdAt };
    });
  }

  async getRevision(projectId: string, revisionNo: number) {
    const sheet = await this.sheetByProject(projectId);
    const r = await this.prisma.boqRevision.findUnique({ where: { sheetId_revisionNo: { sheetId: sheet.id, revisionNo } } });
    if (!r) throw new NotFoundException('Không tìm thấy phiên bản');
    return r;
  }

  // ───────── Từ dữ liệu import Excel ─────────
  async fromImport(projectId: string, input: BoqFromImportInput) {
    const sheet = await this.sheetByProject(projectId);
    const batch = await this.prisma.importBatch.findUnique({ where: { id: input.importBatchId }, include: { rows: { orderBy: { rowNumber: 'asc' } } } });
    if (!batch || batch.projectId !== projectId) throw new NotFoundException('Không tìm thấy phiên import của dự án');
    if (batch.status !== 'CONFIRMED') throw new BadRequestException('Chỉ chuyển được phiên import đã xác nhận');
    const disc = await this.prisma.discipline.findUnique({ where: { id: input.disciplineId } });
    if (!disc) throw new BadRequestException('Bộ môn không tồn tại');
    const rowIds = batch.rows.map((r) => r.id);
    if (await this.prisma.boqItemSource.count({ where: { importRowId: { in: rowIds }, item: { deletedAt: null } } })) {
      throw new ConflictException('Phiên import này đã được chuyển vào BOQ');
    }
    const groups = batch.rows.filter((r) => r.isGroup && r.lineNo);
    const items = batch.rows.filter((r) => !r.isGroup && r.decision !== 'SKIP' && r.resultMaterialId);
    if (!items.length) throw new BadRequestException('Phiên import không có dòng nào đã liên kết vật tư');
    const userId = await this.currentUser.getId();

    return this.prisma.$transaction(
      async (tx) => {
        const catCount = await tx.boqCategory.count({ where: { sheetId: sheet.id, disciplineId: disc.id } });
        let n = catCount;
        const makeCat = async (name: string) => {
          n++;
          return tx.boqCategory.create({
            data: { sheetId: sheet.id, disciplineId: disc.id, name: name.slice(0, 255), code: `${disc.code}.${String(n).padStart(2, '0')}`, sortOrder: disc.sortOrder * 1000 + n },
          });
        };
        const catByGroup = new Map<string, string>();
        let defaultCat: string | null = null;
        const materials = new Map(
          (await tx.material.findMany({ where: { id: { in: items.map((i) => i.resultMaterialId!) } }, include: { unit: true } })).map((m) => [m.id, m]),
        );
        let created = 0;
        let withCost = 0;
        const sortByCat = new Map<string, number>();
        for (const r of items) {
          const parsed = r.parsed as { name: string | null; specification: string | null; unit: string | null; unitCode: string | null; brand: string | null; model: string | null; origin: string | null; numbers: Record<string, string | null> };
          const errors = r.errors as { field: string }[];
          const group = groups.filter((g) => r.parentLineNo && (r.parentLineNo === g.lineNo || r.parentLineNo.startsWith(`${g.lineNo}.`))).pop();
          let categoryId: string;
          if (group) {
            if (!catByGroup.has(group.id)) {
              const gp = group.parsed as { name: string | null };
              catByGroup.set(group.id, (await makeCat(`${group.lineNo}. ${gp.name ?? 'Nhóm'}`)).id);
            }
            categoryId = catByGroup.get(group.id)!;
          } else {
            defaultCat ??= (await makeCat(`${batch.sheetName} (${batch.fileName})`)).id;
            categoryId = defaultCat;
          }
          const m = materials.get(r.resultMaterialId!)!;
          const qtyRaw = errors.some((e) => e.field === 'quantity') ? null : parsed.numbers.quantity;
          const quantity = qtyRaw ? new Prisma.Decimal(qtyRaw).toDecimalPlaces(4).toString() : null;
          const unitOk = !parsed.unitCode || parsed.unitCode === m.unit.code;
          const q = unitOk ? await this.bestQuote(tx, m.id) : null;
          if (q) withCost++;
          const sort = (sortByCat.get(categoryId) ?? 0) + 1;
          sortByCat.set(categoryId, sort);
          const item = await tx.boqItem.create({
            data: {
              sheetId: sheet.id, categoryId, code: await this.nextCode(tx, sheet.id), itemType: input.itemType, materialId: m.id,
              name: parsed.name ?? m.name, description: parsed.specification, brand: parsed.brand, model: parsed.model, origin: parsed.origin,
              unitName: parsed.unit ?? m.unit.name, quantity: dec(quantity), formulaType: 'MANUAL', formulaParams: quantity ? { quantity } : {},
              formulaText: `Từ file ${batch.fileName}, sheet "${batch.sheetName}", dòng ${r.rowNumber}`,
              unitCost: q?.unitCost ?? null, costSource: q ? 'LIBRARY_QUOTE' : 'NONE', supplierQuoteId: q?.id ?? null, costNote: q ? quoteNote(q) : null,
              costAmount: dec(boqLineCost(quantity, q?.unitCost.toString() ?? null)), sourceType: 'EXCEL_IMPORT', sortOrder: sort,
              note: r.lineNo ? `STT gốc: ${r.lineNo}` : null, createdBy: userId, updatedBy: userId,
            },
          });
          await tx.boqItemSource.create({
            data: {
              itemId: item.id, sourceType: 'EXCEL_IMPORT', documentId: batch.documentId, documentVersionNo: batch.documentVersionNo, fileName: batch.fileName,
              sheetOrPage: batch.sheetName, reference: r.mergedRows.length ? `Dòng ${r.rowNumber} (+${r.mergedRows.join(', ')})` : `Dòng ${r.rowNumber}`,
              importRowId: r.id, method: 'Import Excel có mapping cột do người dùng xác nhận', verificationStatus: 'USER_CONFIRMED', createdBy: userId,
            },
          });
          created++;
        }
        await this.touch(tx, sheet.id, userId);
        await this.audit.log({ entityType: 'boq_sheet', entityId: sheet.id, action: 'FROM_IMPORT', after: { importBatchId: batch.id, created, withCost }, userId }, tx);
        return { created, withCost, categories: catByGroup.size + (defaultCat ? 1 : 0) };
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }

  // ───────── Nội bộ ─────────
  private async buildItemData(tx: Tx, input: BoqItemInput) {
    let normId: string | null = null;
    if (input.normId) {
      const norm = await tx.norm.findUnique({ where: { id: input.normId } });
      if (!norm || !norm.isActive) throw new BadRequestException('Định mức không tồn tại hoặc đã ngừng dùng');
      if (!norm.confirmedAt) throw new BadRequestException(`Định mức ${norm.code} v${norm.version} chưa được xác nhận – không dùng được trong BOQ`);
      // Giá trị định mức lấy từ thư viện (không cho sửa tay khi đã chọn định mức)
      input = { ...input, formulaParams: { ...input.formulaParams, normPerPoint: norm.value.toString() } };
      normId = norm.id;
    }
    const evaluated = input.formulaType === 'MANUAL' || input.formulaType === 'DRAWING'
      ? input.formulaParams.quantity
        ? calc(() => evaluateQuantity({ type: input.formulaType as QuantityFormulaType, params: input.formulaParams, factor: input.factor, factorConfirmed: input.factorConfirmed }))
        : null
      : calc(() => evaluateQuantity({ type: input.formulaType as QuantityFormulaType, params: input.formulaParams, factor: input.factor, factorConfirmed: input.factorConfirmed }));
    if (input.formulaType === 'DRAWING' && evaluated && !input.drawingRef) {
      throw new BadRequestException('Khối lượng theo bản vẽ cần ghi tham chiếu bản vẽ (tên file, trang/layer...)');
    }
    let material: { id: string; unit: { code: string; name: string } } | null = null;
    if (input.materialId) {
      material = await tx.material.findFirst({ where: { id: input.materialId, deletedAt: null }, include: { unit: true } });
      if (!material) throw new BadRequestException('Vật tư không tồn tại');
    }
    let unitName = input.unitName ?? null;
    let unitCost: string | null = null;
    let supplierQuoteId: string | null = null;
    let costNote: string | null = input.costNote ?? null;
    let laborRateId: string | null = null;
    if (input.costSource === 'LIBRARY_QUOTE') {
      if (unitName && unitCode(unitName) !== material!.unit.code) {
        throw new BadRequestException(`Đơn vị dòng (${unitName}) khác đơn vị vật tư (${material!.unit.name}) – không lấy giá thư viện được`);
      }
      unitName = material!.unit.name;
      const q = await this.bestQuote(tx, material!.id);
      if (!q) throw new BadRequestException('Vật tư chưa có báo giá còn hiệu lực trong thư viện');
      unitCost = q.unitCost.toString();
      supplierQuoteId = q.id;
      costNote = quoteNote(q);
    } else if (input.costSource === 'LABOR_RATE') {
      const lr = await tx.laborRate.findUnique({ where: { id: input.laborRateId! } });
      if (!lr || !lr.isActive) throw new BadRequestException('Đơn giá nhân công không tồn tại hoặc đã ngừng dùng');
      if (!lr.confirmedAt) throw new BadRequestException(`Đơn giá nhân công ${lr.code} v${lr.version} chưa được xác nhận – không dùng được trong BOQ`);
      if (unitName && unitCode(unitName) !== unitCode(lr.unit)) {
        throw new BadRequestException(`Đơn vị dòng (${unitName}) khác đơn vị của đơn giá nhân công (${lr.unit})`);
      }
      unitName = lr.unit;
      unitCost = lr.rate.toString();
      laborRateId = lr.id;
      costNote = laborNote(lr);
    } else if (input.costSource === 'MANUAL') {
      unitCost = new Prisma.Decimal(input.unitCost!).toDecimalPlaces(4).toString();
    } else {
      costNote = null;
    }
    const quantity = evaluated?.quantity ?? null;
    const usesFactor = input.factor && !new Prisma.Decimal(input.factor).eq(1);
    return {
      categoryId: input.categoryId, itemType: input.itemType, materialId: material?.id ?? null, name: input.name,
      description: input.description ?? null, brand: input.brand ?? null, model: input.model ?? null, origin: input.origin ?? null, unitName,
      quantity: dec(quantity), formulaType: input.formulaType, formulaParams: input.formulaParams,
      factor: usesFactor ? new Prisma.Decimal(input.factor!) : null, factorConfirmed: usesFactor ? input.factorConfirmed : false,
      // Nhập tay / theo bản vẽ không hệ số: không có phép tính → không lưu diễn giải (nguồn bản vẽ nằm ở bảng nguồn).
      formulaText: evaluated && (usesFactor || (input.formulaType !== 'MANUAL' && input.formulaType !== 'DRAWING')) ? evaluated.expression : null, unitCost: dec(unitCost), costSource: input.costSource, supplierQuoteId, costNote,
      costAmount: dec(calc(() => boqLineCost(quantity, unitCost))), note: input.note ?? null, normId, laborRateId,
    };
  }

  /** Báo giá hợp lệ mới nhất (không hủy, còn hiệu lực) – giá vốn đã quy về đơn vị vật tư. */
  private bestQuote(tx: Tx, materialId: string) {
    return tx.supplierQuote.findFirst({
      where: { materialId, isVoided: false, OR: [{ validUntil: null }, { validUntil: { gte: today() } }] },
      orderBy: [{ quoteDate: 'desc' }, { createdAt: 'desc' }],
      include: { supplier: { select: { name: true } } },
    });
  }

  private async getItem(sheetId: string, itemId: string) {
    const i = await this.prisma.boqItem.findFirst({ where: { id: itemId, sheetId, deletedAt: null } });
    if (!i) throw new NotFoundException('Không tìm thấy dòng BOQ');
    return i;
  }

  private async assertCategory(tx: Tx, sheetId: string, categoryId: string) {
    if (!(await tx.boqCategory.findFirst({ where: { id: categoryId, sheetId, deletedAt: null } }))) throw new BadRequestException('Nhóm không thuộc BOQ này');
  }

  private async nextCode(tx: Tx, sheetId: string) {
    const s = await tx.boqSheet.update({ where: { id: sheetId }, data: { nextItemNo: { increment: 1 } }, select: { nextItemNo: true } });
    return `BOQ-${String(s.nextItemNo - 1).padStart(4, '0')}`;
  }

  private async nextSort(tx: Tx, categoryId: string) {
    const m = await tx.boqItem.aggregate({ where: { categoryId }, _max: { sortOrder: true } });
    return (m._max.sortOrder ?? 0) + 1;
  }

  private touch(tx: Tx, sheetId: string, userId: string | null) {
    return tx.boqSheet.update({ where: { id: sheetId }, data: { version: { increment: 1 }, updatedBy: userId } });
  }
}

function laborNote(r: { code: string; version: number; referenceSource: string }) {
  return `Đơn giá nhân công ${r.code} v${r.version} – ${r.referenceSource}`.slice(0, 500);
}

function quoteNote(q: { quoteDate: Date; supplier: { name: string } | null }) {
  return `Báo giá ${q.supplier?.name ?? 'không ghi NCC'} ngày ${q.quoteDate.toISOString().slice(0, 10)}`;
}
