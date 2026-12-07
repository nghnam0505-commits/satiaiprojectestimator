import { Prisma } from '@prisma/client';

/** Dữ liệu tối thiểu để dựng bản khách hàng – dùng được cho dự toán hiện tại và snapshot phiên bản. */
export interface EstimateViewSource {
  project: { code: string; name: string; customer?: { id?: string; name: string } | null };
  disciplines: { id: string; code: string; name: string }[];
  categories: { id: string; code: string; name: string; disciplineId: string }[];
  lines: {
    code: string; name: string; description: string | null; brand: string | null; model: string | null; origin: string | null;
    unitName: string | null; quantity: string | null; taxCode: string | null; categoryId: string; disciplineId: string | null;
    calc: { unitSellPrice: string | null; sellAmount: string | null; taxRate: string | null } | null;
  }[];
  result: {
    sellBeforeDiscount: string; discountTotal: string; sellingPrice: string; vatTotal: string; totalPayment: string; vatComplete: boolean;
    vatByRate: { key: string; rate: string | null; base: string; vat: string }[];
  };
}

/**
 * Bản dành cho khách hàng: chỉ hạng mục, SL, đơn giá bán, thành tiền, thuế, tổng.
 * KHÔNG có giá vốn, chi phí phân bổ, lợi nhuận, margin (Phần 11.4).
 */
export function buildCustomerView(e: EstimateViewSource) {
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
    project: { code: e.project.code, name: e.project.name, customer: e.project.customer ?? null },
    disciplines: e.disciplines.map((d) => ({ id: d.id, code: d.code, name: d.name })),
    categories: e.categories.map((c) => ({ id: c.id, code: c.code, name: c.name, disciplineId: c.disciplineId })),
    lines,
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
export type CustomerView = ReturnType<typeof buildCustomerView>;
