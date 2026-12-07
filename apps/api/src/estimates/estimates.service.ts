import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CalculationError, computeEstimate, type EstimateLineInput, type EstimateResult } from '@sati/calculation-engine';
import {
  BOQ_ITEM_TYPES,
  type EstimateSettingsInput, type LineOverrideInput, type ProjectCostInput,
} from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';

type Tx = Prisma.TransactionClient;
const dec = (v: string | null | undefined) => (v === null || v === undefined || v === '' ? null : new Prisma.Decimal(v));
const str = (v: Prisma.Decimal | null | undefined) => (v === null || v === undefined ? null : v.toString());

function calc<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof CalculationError) throw new BadRequestException(e.message);
    throw e;
  }
}

const estimateInclude = {
  project: { select: { id: true, code: true, name: true, status: true, budgetVnd: true, customer: { select: { id: true, name: true } } } },
  costs: { where: { deletedAt: null }, orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }], include: { discipline: { select: { id: true, code: true, name: true } } } },
  marginRules: true,
  taxRules: { include: { taxRate: true } },
  lineOverrides: { include: { taxRate: true } },
  revisions: {
    orderBy: { revisionNo: 'desc' },
    select: {
      id: true, revisionNo: true, note: true, boqRevisionNo: true, estimateVersion: true, boqVersion: true, totalCost: true, sellingPrice: true, profit: true, actualMargin: true,
      targetMargin: true, vatTotal: true, totalPayment: true, createdAt: true, approvals: { orderBy: { createdAt: 'desc' } },
    },
  },
} satisfies Prisma.EstimateInclude;
type EstimateFull = Prisma.EstimateGetPayload<{ include: typeof estimateInclude }>;

/**
 * Dự toán nội bộ (Module 08 + 09): giá thành, lợi nhuận, giá bán, VAT.
 * Mọi con số tính bằng `computeEstimate` (calculation-engine, Decimal) từ dữ liệu BOQ hiện tại + cấu hình dự án.
 * Không có margin, VAT, tỷ lệ chi phí mặc định – người dùng nhập cho từng dự án.
 */
@Injectable()
export class EstimatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  async create(projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, deletedAt: null } });
    if (!project) throw new NotFoundException('Không tìm thấy dự án');
    if (!(await this.prisma.boqSheet.findUnique({ where: { projectId } }))) throw new BadRequestException('Dự án chưa có BOQ – lập BOQ trước khi lập dự toán');
    if (await this.prisma.estimate.findUnique({ where: { projectId } })) throw new ConflictException('Dự án đã có dự toán');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const e = await tx.estimate.create({ data: { projectId, createdBy: userId, updatedBy: userId } });
      await this.audit.log({ entityType: 'estimate', entityId: e.id, action: 'CREATE', after: e, userId }, tx);
      return e;
    });
  }

  private async estimateOf(projectId: string) {
    const e = await this.prisma.estimate.findUnique({ where: { projectId } });
    if (!e) throw new NotFoundException('Dự án chưa có dự toán');
    return e;
  }

  /** Tính dự toán đầy đủ từ BOQ hiện tại. */
  async get(projectId: string) {
    const est = await this.prisma.estimate.findUnique({ where: { projectId }, include: estimateInclude });
    if (!est) throw new NotFoundException('Dự án chưa có dự toán');
    return this.build(est);
  }

  private async build(est: EstimateFull) {
    const sheet = await this.prisma.boqSheet.findUnique({
      where: { projectId: est.projectId },
      include: {
        categories: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }], include: { discipline: true } },
        items: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] },
      },
    });
    const categories = sheet?.categories ?? [];
    const items = sheet?.items ?? [];
    const catById = new Map(categories.map((c) => [c.id, c]));
    const quoteIds = items.map((i) => i.supplierQuoteId).filter((x): x is string => !!x);
    const quotes = quoteIds.length
      ? await this.prisma.supplierQuote.findMany({ where: { id: { in: quoteIds } }, select: { id: true, supplier: { select: { name: true } } } })
      : [];
    const supplierOf = new Map(quotes.map((q) => [q.id, q.supplier?.name ?? null]));
    const overrides = new Map(est.lineOverrides.map((o) => [o.boqItemId, o]));
    const rule = (scope: string, key: string) => est.taxRules.find((r) => r.scope === scope && r.targetKey === key);

    const taxOf = (i: (typeof items)[number]) => {
      const cat = catById.get(i.categoryId);
      const o = overrides.get(i.id);
      if (o?.taxRate) return { t: o.taxRate, source: 'LINE' as const };
      const r = rule('CATEGORY', i.categoryId) ?? (cat ? rule('DISCIPLINE', cat.disciplineId) : undefined);
      if (r) return { t: r.taxRate, source: r.scope as 'CATEGORY' | 'DISCIPLINE' };
      const it = rule('ITEM_TYPE', i.itemType);
      if (it) return { t: it.taxRate, source: 'ITEM_TYPE' as const };
      return null;
    };

    const lineInputs: EstimateLineInput[] = items.map((i) => {
      const tax = taxOf(i);
      const o = overrides.get(i.id);
      return {
        id: i.id, disciplineId: catById.get(i.categoryId)?.disciplineId ?? '', categoryId: i.categoryId, itemType: i.itemType,
        supplierName: i.supplierQuoteId ? supplierOf.get(i.supplierQuoteId) ?? null : null,
        quantity: str(i.quantity), directCost: str(i.costAmount),
        unitSellPriceOverride: str(o?.unitSellPrice),
        taxRate: tax ? str(tax.t.rate) : undefined, taxKey: tax?.t.code ?? null,
      };
    });
    const margins = (scope: string) => Object.fromEntries(est.marginRules.filter((r) => r.scope === scope).map((r) => [r.targetId, r.margin.toString()]));
    const result: EstimateResult = calc(() =>
      computeEstimate({
        lines: lineInputs,
        extraCosts: est.costs.map((c) => ({ id: c.id, kind: c.kind, disciplineId: c.disciplineId, mode: c.mode, amount: str(c.amount), rate: str(c.rate), base: c.base })),
        contingency:
          est.contingencyMode === 'AMOUNT' ? { mode: 'AMOUNT', amount: str(est.contingencyAmount) ?? '0' }
            : est.contingencyMode === 'RATE' ? { mode: 'RATE', rate: str(est.contingencyRate) ?? '0', base: est.contingencyBase ?? 'DIRECT' }
              : { mode: 'NONE' },
        targetMargin: str(est.targetMargin),
        disciplineMargins: margins('DISCIPLINE'),
        categoryMargins: margins('CATEGORY'),
        discountRate: str(est.discountRate),
        discountAmount: str(est.discountAmount),
      }),
    );
    const resultById = new Map(result.lines.map((l) => [l.id, l]));
    const lines = items.map((i) => {
      const cat = catById.get(i.categoryId);
      const tax = taxOf(i);
      const o = overrides.get(i.id);
      return {
        boqItemId: i.id, code: i.code, name: i.name, description: i.description, brand: i.brand, model: i.model, origin: i.origin,
        unitName: i.unitName, itemType: i.itemType, boqStatus: i.status, categoryId: i.categoryId, disciplineId: cat?.disciplineId ?? null,
        quantity: str(i.quantity), unitCost: str(i.unitCost), factor: str(i.factor),
        taxRateId: tax?.t.id ?? null, taxCode: tax?.t.code ?? null, taxSource: tax?.source ?? null,
        overrideUnitSellPrice: str(o?.unitSellPrice), overrideTaxRateId: o?.taxRateId ?? null, overrideNote: o?.note ?? null,
        calc: resultById.get(i.id) ?? null,
      };
    });

    const warnings = [...result.warnings] as { code: string; message: string; refs?: string[] }[];
    const factorLines = items.filter((i) => i.factor !== null).map((i) => i.code);
    if (est.contingencyMode !== 'NONE' && factorLines.length) {
      warnings.push({ code: 'CONTINGENCY_DOUBLE_COUNT_RISK', message: `${factorLines.length} dòng BOQ đã áp hệ số hao hụt/dự phòng trong khối lượng (${factorLines.slice(0, 5).join(', ')}${factorLines.length > 5 ? '…' : ''}) – kiểm tra để không tính dự phòng trùng`, refs: factorLines });
    }
    const budget = est.project.budgetVnd;
    const overBudget = budget !== null && new Prisma.Decimal(result.totalPayment).gt(budget) && new Prisma.Decimal(result.sellingPrice).gt(0);
    if (overBudget) warnings.push({ code: 'OVER_BUDGET', message: `Tổng thanh toán (gồm VAT) vượt ngân sách dự kiến của dự án` });
    const last = est.revisions[0];

    return {
      id: est.id, projectId: est.projectId, project: { ...est.project, budgetVnd: str(est.project.budgetVnd) },
      settings: {
        targetMargin: str(est.targetMargin), discountRate: str(est.discountRate), discountAmount: str(est.discountAmount),
        contingencyMode: est.contingencyMode, contingencyRate: str(est.contingencyRate), contingencyAmount: str(est.contingencyAmount),
        contingencyBase: est.contingencyBase, contingencyNote: est.contingencyNote, note: est.note,
      },
      status: est.status, approvedRevisionNo: est.approvedRevisionNo, version: est.version, currentRevisionNo: est.currentRevisionNo, updatedAt: est.updatedAt,
      boqRevisionNo: sheet?.currentRevisionNo ?? null, boqVersion: sheet?.version ?? null, boqUpdatedAt: sheet?.updatedAt ?? null,
      categories: categories.map((c) => ({ id: c.id, code: c.code, name: c.name, disciplineId: c.disciplineId })),
      disciplines: [...new Map(categories.map((c) => [c.discipline.id, { id: c.discipline.id, code: c.discipline.code, name: c.discipline.name, sortOrder: c.discipline.sortOrder }])).values()].sort((a, b) => a.sortOrder - b.sortOrder),
      costs: est.costs.map((c) => ({ ...c, amount: str(c.amount), rate: str(c.rate), computedAmount: result.extraCosts.find((x) => x.id === c.id)?.amount ?? null })),
      marginRules: est.marginRules.map((r) => ({ id: r.id, scope: r.scope, targetId: r.targetId, margin: r.margin.toString() })),
      taxRules: est.taxRules.map((r) => ({ id: r.id, scope: r.scope, targetKey: r.targetKey, taxRateId: r.taxRateId, taxCode: r.taxRate.code })),
      lines,
      result: { ...result, lines: undefined, warnings },
      budget: { budgetVnd: str(budget), overBudget },
      revisions: est.revisions.map((r) => ({
        ...r, totalCost: r.totalCost.toString(), sellingPrice: r.sellingPrice.toString(), profit: r.profit.toString(), actualMargin: str(r.actualMargin),
        targetMargin: str(r.targetMargin), vatTotal: r.vatTotal.toString(), totalPayment: r.totalPayment.toString(),
      })),
      hasUnsavedChanges: !last || last.estimateVersion !== est.version || (last.boqVersion ?? null) !== (sheet?.version ?? null),
    };
  }

  /** Bản dành cho khách hàng: chỉ hạng mục, SL, đơn giá bán, thành tiền, thuế, tổng – KHÔNG có giá vốn/lợi nhuận. */
  async customerView(projectId: string) {
    const e = await this.get(projectId);
    const r = e.result;
    // Thứ tự hiển thị cho khách: bộ môn → nhóm → dòng (STT liên tục theo đúng thứ tự trình bày).
    const discOrder = new Map(e.disciplines.map((d, i) => [d.id, i]));
    const catOrder = new Map(e.categories.map((c, i) => [c.id, i]));
    const lines = e.lines
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => l.calc?.sellAmount !== null && l.calc?.sellAmount !== undefined)
      .sort((a, b) => (discOrder.get(a.l.disciplineId ?? '') ?? 0) - (discOrder.get(b.l.disciplineId ?? '') ?? 0)
        || (catOrder.get(a.l.categoryId) ?? 0) - (catOrder.get(b.l.categoryId) ?? 0) || a.i - b.i)
      .map(({ l }, idx) => ({
        no: idx + 1, code: l.code, name: l.name, description: l.description, brand: l.brand, model: l.model, origin: l.origin,
        unitName: l.unitName, quantity: l.quantity, unitPrice: l.calc!.unitSellPrice, amount: l.calc!.sellAmount,
        taxCode: l.taxCode, taxRate: l.calc!.taxRate, categoryId: l.categoryId, disciplineId: l.disciplineId,
      }));
    const groupSell = (key: 'disciplineId' | 'categoryId') => {
      const m = new Map<string, Prisma.Decimal>();
      for (const l of lines) m.set(l[key] ?? '', (m.get(l[key] ?? '') ?? new Prisma.Decimal(0)).add(l.amount!));
      return Object.fromEntries([...m].map(([k, v]) => [k, v.toString()]));
    };
    const notPriced = e.lines.length - lines.length;
    return {
      project: { code: e.project.code, name: e.project.name, customer: e.project.customer },
      disciplines: e.disciplines, categories: e.categories, lines,
      byDiscipline: groupSell('disciplineId'), byCategory: groupSell('categoryId'),
      totals: {
        subtotal: r.sellBeforeDiscount, discount: r.discountTotal, afterDiscount: r.sellingPrice,
        vatByRate: r.vatByRate.map((v) => ({ key: v.key, rate: v.rate, base: v.base, vat: v.vat })), vatTotal: r.vatTotal, totalPayment: r.totalPayment,
      },
      notes: [
        ...(notPriced ? [`${notPriced} hạng mục chưa có giá bán – chưa đưa vào bản này`] : []),
        ...(!r.vatComplete ? ['Còn hạng mục chưa xác định thuế suất VAT'] : []),
      ],
    };
  }

  async list() {
    const ests = await this.prisma.estimate.findMany({ where: { project: { deletedAt: null } }, include: estimateInclude, orderBy: { updatedAt: 'desc' } });
    const out = [];
    for (const e of ests) {
      try {
        const b = await this.build(e);
        out.push({
          id: b.id, projectId: b.projectId, project: b.project, status: b.status, currentRevisionNo: b.currentRevisionNo, approvedRevisionNo: b.approvedRevisionNo,
          updatedAt: b.updatedAt, totalCost: b.result.totalCost, sellingPrice: b.result.sellingPrice, profit: b.result.profit,
          actualMargin: b.result.actualMargin, targetMargin: b.result.targetMargin, marginGap: b.result.marginGap, vatTotal: b.result.vatTotal,
          totalPayment: b.result.totalPayment, overBudget: b.budget.overBudget, warnings: b.result.warnings.length, error: null as string | null,
        });
      } catch (err) {
        out.push({ id: e.id, projectId: e.projectId, project: { ...e.project, budgetVnd: str(e.project.budgetVnd) }, status: e.status, error: (err as Error).message });
      }
    }
    return out;
  }

  // ───────── Cấu hình ─────────
  async updateSettings(projectId: string, input: EstimateSettingsInput) {
    const before = await this.estimateOf(projectId);
    if (before.version !== input.expectedVersion) throw new ConflictException('Dự toán vừa được thay đổi ở nơi khác – tải lại trước khi lưu');
    const userId = await this.currentUser.getId();
    const data = {
      targetMargin: dec(input.targetMargin), discountRate: dec(input.discountRate), discountAmount: dec(input.discountAmount),
      contingencyMode: input.contingencyMode,
      contingencyRate: input.contingencyMode === 'RATE' ? dec(input.contingencyRate) : null,
      contingencyAmount: input.contingencyMode === 'AMOUNT' ? dec(input.contingencyAmount) : null,
      contingencyBase: input.contingencyMode === 'RATE' ? input.contingencyBase : null,
      contingencyNote: input.contingencyMode === 'NONE' ? null : input.contingencyNote, note: input.note,
    };
    return this.prisma.$transaction(async (tx) => {
      const u = await tx.estimate.updateMany({ where: { id: before.id, version: input.expectedVersion }, data: { ...data, version: { increment: 1 }, status: 'DRAFT', updatedBy: userId } });
      if (!u.count) throw new ConflictException('Dự toán vừa được thay đổi ở nơi khác – tải lại trước khi lưu');
      await this.audit.log({ entityType: 'estimate', entityId: before.id, action: 'UPDATE_SETTINGS', before, after: data, userId }, tx);
      return { ok: true };
    });
  }

  async createCost(projectId: string, input: ProjectCostInput) {
    const est = await this.estimateOf(projectId);
    await this.assertDiscipline(input.disciplineId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const max = await tx.projectCost.aggregate({ where: { estimateId: est.id, kind: input.kind }, _max: { sortOrder: true } });
      const c = await tx.projectCost.create({
        data: {
          estimateId: est.id, kind: input.kind, category: input.category as never, name: input.name, disciplineId: input.disciplineId, mode: input.mode,
          amount: input.mode === 'AMOUNT' ? dec(input.amount) : null, rate: input.mode === 'RATE' ? dec(input.rate) : null,
          base: input.mode === 'RATE' ? input.base : null, note: input.note ?? null, sortOrder: (max._max.sortOrder ?? 0) + 1, createdBy: userId, updatedBy: userId,
        },
      });
      await this.touch(tx, est.id, userId);
      await this.audit.log({ entityType: 'project_cost', entityId: c.id, action: 'CREATE', after: c, userId }, tx);
      return c;
    });
  }

  async updateCost(projectId: string, costId: string, input: ProjectCostInput) {
    const est = await this.estimateOf(projectId);
    const before = await this.prisma.projectCost.findFirst({ where: { id: costId, estimateId: est.id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy khoản chi phí');
    await this.assertDiscipline(input.disciplineId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.projectCost.update({
        where: { id: costId },
        data: {
          kind: input.kind, category: input.category as never, name: input.name, disciplineId: input.disciplineId, mode: input.mode,
          amount: input.mode === 'AMOUNT' ? dec(input.amount) : null, rate: input.mode === 'RATE' ? dec(input.rate) : null,
          base: input.mode === 'RATE' ? input.base : null, note: input.note ?? null, updatedBy: userId,
        },
      });
      await this.touch(tx, est.id, userId);
      await this.audit.log({ entityType: 'project_cost', entityId: c.id, action: 'UPDATE', before, after: c, userId }, tx);
      return c;
    });
  }

  async deleteCost(projectId: string, costId: string) {
    const est = await this.estimateOf(projectId);
    const before = await this.prisma.projectCost.findFirst({ where: { id: costId, estimateId: est.id, deletedAt: null } });
    if (!before) throw new NotFoundException('Không tìm thấy khoản chi phí');
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await tx.projectCost.update({ where: { id: costId }, data: { deletedAt: new Date(), updatedBy: userId } });
      await this.touch(tx, est.id, userId);
      await this.audit.log({ entityType: 'project_cost', entityId: costId, action: 'SOFT_DELETE', before, userId }, tx);
    });
    return { id: costId, deleted: true };
  }

  async setMarginRule(projectId: string, input: { scope: 'DISCIPLINE' | 'CATEGORY'; targetId: string; margin: string | null }) {
    const est = await this.estimateOf(projectId);
    if (input.scope === 'DISCIPLINE') await this.assertDiscipline(input.targetId);
    else if (!(await this.prisma.boqCategory.findFirst({ where: { id: input.targetId, deletedAt: null, sheet: { projectId } } }))) throw new BadRequestException('Nhóm không thuộc BOQ của dự án');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const key = { estimateId_scope_targetId: { estimateId: est.id, scope: input.scope, targetId: input.targetId } };
      const before = await tx.marginRule.findUnique({ where: key });
      if (input.margin === null) {
        if (before) await tx.marginRule.delete({ where: key });
      } else {
        await tx.marginRule.upsert({ where: key, create: { estimateId: est.id, scope: input.scope, targetId: input.targetId, margin: new Prisma.Decimal(input.margin) }, update: { margin: new Prisma.Decimal(input.margin) } });
      }
      await this.touch(tx, est.id, userId);
      await this.audit.log({ entityType: 'estimate', entityId: est.id, action: 'SET_MARGIN_RULE', before, after: input, userId }, tx);
      return { ok: true };
    });
  }

  async setTaxRule(projectId: string, input: { scope: 'ITEM_TYPE' | 'DISCIPLINE' | 'CATEGORY'; targetKey: string; taxRateId: string | null }) {
    const est = await this.estimateOf(projectId);
    if (input.scope === 'DISCIPLINE') await this.assertDiscipline(input.targetKey);
    if (input.scope === 'CATEGORY' && !(await this.prisma.boqCategory.findFirst({ where: { id: input.targetKey, deletedAt: null, sheet: { projectId } } }))) {
      throw new BadRequestException('Nhóm không thuộc BOQ của dự án');
    }
    if (input.scope === 'ITEM_TYPE' && !(input.targetKey in BOQ_ITEM_TYPES)) throw new BadRequestException('Loại dòng không hợp lệ');
    if (input.taxRateId) await this.assertTaxRate(input.taxRateId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const key = { estimateId_scope_targetKey: { estimateId: est.id, scope: input.scope, targetKey: input.targetKey } };
      const before = await tx.taxRule.findUnique({ where: key });
      if (!input.taxRateId) {
        if (before) await tx.taxRule.delete({ where: key });
      } else {
        await tx.taxRule.upsert({ where: key, create: { estimateId: est.id, scope: input.scope, targetKey: input.targetKey, taxRateId: input.taxRateId }, update: { taxRateId: input.taxRateId } });
      }
      await this.touch(tx, est.id, userId);
      await this.audit.log({ entityType: 'estimate', entityId: est.id, action: 'SET_TAX_RULE', before, after: input, userId }, tx);
      return { ok: true };
    });
  }

  /** Đơn giá bán nhập tay / thuế suất riêng cho một dòng. Trường không gửi = giữ nguyên; null = bỏ ghi đè. */
  async setLineOverride(projectId: string, input: LineOverrideInput) {
    const est = await this.estimateOf(projectId);
    const item = await this.prisma.boqItem.findFirst({ where: { id: input.boqItemId, deletedAt: null, sheet: { projectId } } });
    if (!item) throw new BadRequestException('Dòng không thuộc BOQ của dự án');
    if (input.taxRateId) await this.assertTaxRate(input.taxRateId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const key = { estimateId_boqItemId: { estimateId: est.id, boqItemId: item.id } };
      const before = await tx.estimateLineOverride.findUnique({ where: key });
      const next = {
        unitSellPrice: input.unitSellPrice === undefined ? before?.unitSellPrice ?? null : dec(input.unitSellPrice),
        taxRateId: input.taxRateId === undefined ? before?.taxRateId ?? null : input.taxRateId,
        note: input.note === undefined ? before?.note ?? null : input.note,
      };
      if (next.unitSellPrice !== null && !next.note) throw new BadRequestException('Ghi lý do khi nhập đơn giá bán riêng cho dòng');
      if (next.unitSellPrice === null && next.taxRateId === null) {
        if (before) await tx.estimateLineOverride.delete({ where: key });
      } else {
        await tx.estimateLineOverride.upsert({ where: key, create: { estimateId: est.id, boqItemId: item.id, ...next, updatedBy: userId }, update: { ...next, updatedBy: userId } });
      }
      await this.touch(tx, est.id, userId);
      await this.audit.log({ entityType: 'estimate_item', entityId: item.id, action: 'SET_OVERRIDE', before, after: next, userId }, tx);
      return { ok: true };
    });
  }

  // ───────── Phiên bản & duyệt ─────────
  async createRevision(projectId: string, note?: string) {
    const e = await this.get(projectId);
    if (!e.lines.length || e.result.warnings.some((w) => w.code === 'NO_LINES')) throw new BadRequestException('Chưa có dòng BOQ đủ dữ liệu để lưu dự toán');
    if (e.result.warnings.some((w) => w.code === 'NO_MARGIN')) throw new BadRequestException('Còn dòng chưa có giá bán (chưa nhập margin) – chưa lưu được phiên bản dự toán');
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.estimate.updateMany({ where: { id: e.id, version: e.version }, data: { currentRevisionNo: { increment: 1 }, status: 'DRAFT' } });
      if (!locked.count) throw new ConflictException('Dự toán vừa thay đổi – tải lại rồi lưu phiên bản');
      const revisionNo = e.currentRevisionNo + 1;
      const r = e.result;
      const snapshot = JSON.parse(JSON.stringify({
        project: e.project, settings: e.settings, costs: e.costs, marginRules: e.marginRules, taxRules: e.taxRules,
        disciplines: e.disciplines, categories: e.categories, lines: e.lines, result: r, budget: e.budget, boqRevisionNo: e.boqRevisionNo,
      })) as Prisma.InputJsonValue;
      const rev = await tx.estimateRevision.create({
        data: {
          estimateId: e.id, revisionNo, note: note ?? null, boqRevisionNo: e.boqRevisionNo, estimateVersion: e.version, boqVersion: e.boqVersion, snapshot,
          totalCost: new Prisma.Decimal(r.totalCost), sellingPrice: new Prisma.Decimal(r.sellingPrice), profit: new Prisma.Decimal(r.profit),
          actualMargin: dec(r.actualMargin), targetMargin: dec(r.targetMargin), vatTotal: new Prisma.Decimal(r.vatTotal), totalPayment: new Prisma.Decimal(r.totalPayment),
          createdBy: userId,
        },
      });
      await this.audit.log({ entityType: 'estimate_revision', entityId: rev.id, action: 'CREATE', after: { revisionNo, totalCost: r.totalCost, sellingPrice: r.sellingPrice, note }, userId }, tx);
      return { id: rev.id, revisionNo, totalCost: r.totalCost, sellingPrice: r.sellingPrice, profit: r.profit, actualMargin: r.actualMargin, createdAt: rev.createdAt };
    });
  }

  async getRevision(projectId: string, revisionNo: number) {
    const est = await this.estimateOf(projectId);
    const r = await this.prisma.estimateRevision.findUnique({ where: { estimateId_revisionNo: { estimateId: est.id, revisionNo } }, include: { approvals: true } });
    if (!r) throw new NotFoundException('Không tìm thấy phiên bản dự toán');
    return r;
  }

  /** Duyệt nội bộ phiên bản mới nhất. Không duyệt khi còn dòng thiếu dữ liệu hoặc thiếu thuế suất. */
  async approve(projectId: string, input: { revisionNo: number; action: 'APPROVE' | 'REJECT'; note?: string }) {
    const e = await this.get(projectId);
    const rev = await this.prisma.estimateRevision.findUnique({ where: { estimateId_revisionNo: { estimateId: e.id, revisionNo: input.revisionNo } } });
    if (!rev) throw new NotFoundException('Không tìm thấy phiên bản dự toán');
    if (input.revisionNo !== e.currentRevisionNo) throw new BadRequestException('Chỉ duyệt phiên bản mới nhất');
    if (input.action === 'APPROVE') {
      if (e.hasUnsavedChanges) throw new BadRequestException('Dự toán/BOQ đã thay đổi sau phiên bản này – lưu phiên bản mới rồi duyệt');
      const snap = rev.snapshot as { result?: { warnings?: { code: string }[] } };
      const blocking = (snap.result?.warnings ?? []).filter((w) => ['INCOMPLETE_LINES', 'TAX_NOT_CONFIGURED', 'NO_MARGIN'].includes(w.code));
      if (blocking.length) throw new BadRequestException('Không duyệt được: còn dòng thiếu khối lượng/giá vốn hoặc chưa có thuế suất VAT');
    }
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      await tx.estimateApproval.create({ data: { estimateId: e.id, revisionId: rev.id, action: input.action, note: input.note ?? null, createdBy: userId } });
      await tx.estimate.update({
        where: { id: e.id },
        data: input.action === 'APPROVE' ? { status: 'INTERNAL_APPROVED', approvedRevisionNo: rev.revisionNo } : { status: 'DRAFT' },
      });
      await this.audit.log({ entityType: 'estimate', entityId: e.id, action: input.action, after: { revisionNo: rev.revisionNo, note: input.note }, userId }, tx);
      return { ok: true, status: input.action === 'APPROVE' ? 'INTERNAL_APPROVED' : 'DRAFT' };
    });
  }

  // ───────── Nội bộ ─────────
  private async assertDiscipline(id: string | null | undefined) {
    if (id && !(await this.prisma.discipline.findUnique({ where: { id } }))) throw new BadRequestException('Bộ môn không tồn tại');
  }

  private async assertTaxRate(id: string) {
    const t = await this.prisma.taxRate.findUnique({ where: { id } });
    if (!t || !t.isActive) throw new BadRequestException('Thuế suất không tồn tại hoặc đã ngừng dùng');
  }

  private touch(tx: Tx, estimateId: string, userId: string) {
    return tx.estimate.update({ where: { id: estimateId }, data: { version: { increment: 1 }, status: 'DRAFT', updatedBy: userId } });
  }
}
