import Decimal from 'decimal.js';
import { CalculationError, D, DecimalInput, ROUNDING, roundMoney, toD } from './decimal';

/**
 * ENGINE DỰ TOÁN (Phần 7 + 8 Master Prompt).
 *
 * C (tổng giá thành) = Trực tiếp (BOQ + trực tiếp bổ sung) + Gián tiếp + Dự phòng.
 * Phần ngoài BOQ được PHÂN BỔ vào từng dòng BOQ theo tỷ trọng giá vốn trực tiếp (phương pháp
 * phần dư lớn nhất – tổng phân bổ luôn khớp đúng đến đồng).
 * Giá bán từng dòng theo MARGIN: đơn giá bán = làm tròn đồng( giá thành dòng / SL / (1 − M) ), M lấy theo
 * ưu tiên: nhóm → bộ môn → mục tiêu dự án. Người dùng có thể nhập đơn giá bán riêng cho dòng.
 * Chiết khấu (tỷ lệ rồi số tiền) phân bổ theo giá bán dòng; VAT tính trên giá sau chiết khấu, theo thuế suất
 * cấu hình cho từng dòng, cộng theo từng thuế suất. Engine KHÔNG có thuế suất, margin hay tỷ lệ mặc định nào.
 */

export type ExtraCostBase = 'BOQ_DIRECT' | 'DIRECT_TOTAL';

export interface EstimateLineInput {
  id: string;
  disciplineId: string;
  categoryId: string;
  itemType: string;
  /** Nhà cung cấp của giá vốn (để phân tích theo NCC). */
  supplierName?: string | null;
  quantity: DecimalInput | null;
  /** Thành tiền giá vốn trực tiếp của dòng BOQ (đồng). */
  directCost: DecimalInput | null;
  /** Đơn giá bán nhập tay (ghi đè margin). */
  unitSellPriceOverride?: DecimalInput | null;
  /** Thuế suất: chuỗi tỷ lệ ("0.08"); null = không chịu thuế; undefined = CHƯA cấu hình. */
  taxRate?: DecimalInput | null;
  /** Nhãn thuế suất để nhóm báo cáo (vd. mã thuế suất). */
  taxKey?: string | null;
}

export interface ExtraCostInput {
  id: string;
  kind: 'DIRECT' | 'INDIRECT';
  /** Chỉ phân bổ vào các dòng thuộc bộ môn này (trống = toàn dự án). */
  disciplineId?: string | null;
  mode: 'AMOUNT' | 'RATE';
  amount?: DecimalInput | null;
  rate?: DecimalInput | null;
  /** Cơ sở cho chế độ tỷ lệ: giá vốn BOQ hoặc tổng trực tiếp (chỉ dùng cho chi phí gián tiếp). */
  base?: ExtraCostBase | null;
}

export type ContingencyInput =
  | { mode: 'NONE' }
  | { mode: 'AMOUNT'; amount: DecimalInput }
  | { mode: 'RATE'; rate: DecimalInput; base: 'DIRECT' | 'DIRECT_AND_INDIRECT' };

export interface EstimateInput {
  lines: EstimateLineInput[];
  extraCosts: ExtraCostInput[];
  contingency: ContingencyInput;
  /** Margin mục tiêu toàn dự án (0.2 = 20%). null = chưa nhập. */
  targetMargin: DecimalInput | null;
  disciplineMargins?: Record<string, DecimalInput>;
  categoryMargins?: Record<string, DecimalInput>;
  discountRate?: DecimalInput | null;
  discountAmount?: DecimalInput | null;
}

export interface EstimateWarning {
  code:
    | 'INCOMPLETE_LINES' | 'NO_MARGIN' | 'MARGIN_BELOW_TARGET' | 'LINE_MARGIN_BELOW_TARGET' | 'GROUP_MARGIN_BELOW_TARGET'
    | 'TAX_NOT_CONFIGURED' | 'NEGATIVE_PROFIT' | 'DISCIPLINE_COST_UNALLOCATED' | 'NO_LINES';
  message: string;
  refs?: string[];
}

export interface EstimateLineResult {
  id: string;
  disciplineId: string;
  categoryId: string;
  itemType: string;
  quantity: string;
  directCost: string;
  allocatedCost: string;
  fullCost: string;
  /** Margin áp dụng (null nếu giá bán nhập tay hoặc chưa có margin). */
  appliedMargin: string | null;
  marginSource: 'CATEGORY' | 'DISCIPLINE' | 'PROJECT' | 'MANUAL_PRICE' | 'NONE';
  unitSellPrice: string | null;
  sellAmount: string | null;
  discount: string;
  netAmount: string | null;
  taxRate: string | null;
  taxConfigured: boolean;
  vat: string | null;
  profit: string | null;
  actualMargin: string | null;
  belowTarget: boolean;
}

export interface GroupFinance {
  directCost: string;
  fullCost: string;
  sellAmount: string;
  netAmount: string;
  profit: string;
  actualMargin: string | null;
  targetMargin: string | null;
  /** Tỷ trọng giá thành nhóm / tổng giá thành. */
  costShare: string | null;
  lines: number;
}

export interface EstimateResult {
  boqDirect: string;
  extraDirect: string;
  directTotal: string;
  indirectTotal: string;
  contingency: string;
  totalCost: string;
  extraCosts: { id: string; amount: string }[];
  sellBeforeDiscount: string;
  discountRateAmount: string;
  discountFixedAmount: string;
  discountTotal: string;
  sellingPrice: string;
  profit: string;
  actualMargin: string | null;
  targetMargin: string | null;
  marginGap: string | null;
  vatTotal: string;
  vatByRate: { key: string; rate: string | null; base: string; vat: string }[];
  vatComplete: boolean;
  totalPayment: string;
  lines: EstimateLineResult[];
  incompleteLineIds: string[];
  byDiscipline: Record<string, GroupFinance>;
  byCategory: Record<string, GroupFinance>;
  byItemType: Record<string, GroupFinance>;
  bySupplier: Record<string, GroupFinance>;
  warnings: EstimateWarning[];
}

/** Tỷ lệ hợp lệ: 0 ≤ r < 1 (margin, dự phòng) hoặc 0 ≤ r ≤ 1 (chiết khấu, thuế). */
export function assertRateValue(rate: DecimalInput, field: string, allowOne: boolean): Decimal {
  const r = toD(rate, field);
  if (r.isNegative()) throw new CalculationError(`${field} không được âm`);
  if (allowOne ? r.gt(1) : r.gte(1)) throw new CalculationError(`${field} phải nhỏ hơn ${allowOne ? 'hoặc bằng ' : ''}100%`);
  return r;
}

/**
 * Chia `total` (số nguyên đồng) theo trọng số, tổng kết quả luôn đúng bằng `total`
 * (phương pháp phần dư lớn nhất; hòa thì ưu tiên thứ tự xuất hiện).
 */
export function allocateByWeight(total: DecimalInput, weights: DecimalInput[]): Decimal[] {
  const t = roundMoney(total);
  const w = weights.map((x) => toD(x));
  if (w.some((x) => x.isNegative())) throw new CalculationError('Trọng số phân bổ không được âm');
  const sumW = w.reduce((a, x) => a.add(x), new D(0));
  if (w.length === 0 || t.isZero()) return w.map(() => new D(0));
  if (sumW.isZero()) throw new CalculationError('Không có cơ sở để phân bổ (tổng trọng số bằng 0)');
  const raw = w.map((x) => t.mul(x).div(sumW));
  const floor = raw.map((x) => (t.isNegative() ? x.ceil() : x.floor()));
  let rest = t.sub(floor.reduce((a, x) => a.add(x), new D(0)));
  const order = raw.map((x, i) => ({ i, frac: x.sub(floor[i]).abs() })).sort((a, b) => b.frac.cmp(a.frac) || a.i - b.i);
  const step = rest.isNegative() ? -1 : 1;
  for (const o of order) {
    if (rest.isZero()) break;
    floor[o.i] = floor[o.i].add(step);
    rest = rest.sub(step);
  }
  return floor;
}

const zero = () => new D(0);
const s = (d: Decimal) => d.toFixed();
const rateStr = (d: Decimal | null) => (d === null ? null : d.toDecimalPlaces(ROUNDING.RATE_DP).toFixed());

export function computeEstimate(input: EstimateInput): EstimateResult {
  const warnings: EstimateWarning[] = [];
  const target = input.targetMargin === null || input.targetMargin === undefined || input.targetMargin === ''
    ? null : assertRateValue(input.targetMargin, 'Margin mục tiêu', false);
  const discMargins = new Map(Object.entries(input.disciplineMargins ?? {}).map(([k, v]) => [k, assertRateValue(v, 'Margin bộ môn', false)]));
  const catMargins = new Map(Object.entries(input.categoryMargins ?? {}).map(([k, v]) => [k, assertRateValue(v, 'Margin nhóm', false)]));

  // 1. Dòng đủ dữ liệu
  const incompleteLineIds: string[] = [];
  const lines = input.lines.filter((l) => {
    const ok = l.quantity !== null && l.quantity !== undefined && l.quantity !== '' && l.directCost !== null && l.directCost !== undefined && l.directCost !== '';
    if (!ok) incompleteLineIds.push(l.id);
    return ok;
  });
  if (incompleteLineIds.length) {
    warnings.push({ code: 'INCOMPLETE_LINES', message: `${incompleteLineIds.length} dòng BOQ thiếu khối lượng hoặc giá vốn – không được tính vào dự toán`, refs: incompleteLineIds });
  }
  const qty = lines.map((l) => toD(l.quantity!, 'Khối lượng'));
  const direct = lines.map((l) => roundMoney(toD(l.directCost!, 'Giá vốn dòng')));
  if (qty.some((q) => q.isNegative()) || direct.some((d) => d.isNegative())) throw new CalculationError('Khối lượng / giá vốn không được âm');
  const boqDirect = direct.reduce((a, x) => a.add(x), zero());

  // 2. Chi phí trực tiếp bổ sung, gián tiếp
  const amountOf = (c: ExtraCostInput, directTotal: Decimal) => {
    if (c.mode === 'AMOUNT') {
      if (c.amount === null || c.amount === undefined || c.amount === '') throw new CalculationError('Nhập số tiền chi phí');
      const a = roundMoney(c.amount);
      if (a.isNegative()) throw new CalculationError('Chi phí không được âm');
      return a;
    }
    if (c.rate === null || c.rate === undefined || c.rate === '') throw new CalculationError('Nhập tỷ lệ chi phí');
    const r = assertRateValue(c.rate, 'Tỷ lệ chi phí', true);
    const base = c.kind === 'INDIRECT' && c.base === 'DIRECT_TOTAL' ? directTotal : boqDirect;
    return roundMoney(base.mul(r));
  };
  const extraAmounts = new Map<string, Decimal>();
  for (const c of input.extraCosts.filter((x) => x.kind === 'DIRECT')) extraAmounts.set(c.id, amountOf(c, boqDirect));
  const extraDirect = input.extraCosts.filter((x) => x.kind === 'DIRECT').reduce((a, c) => a.add(extraAmounts.get(c.id)!), zero());
  const directTotal = boqDirect.add(extraDirect);
  for (const c of input.extraCosts.filter((x) => x.kind === 'INDIRECT')) extraAmounts.set(c.id, amountOf(c, directTotal));
  const indirectTotal = input.extraCosts.filter((x) => x.kind === 'INDIRECT').reduce((a, c) => a.add(extraAmounts.get(c.id)!), zero());

  // 3. Dự phòng
  let contingency = zero();
  const ct = input.contingency;
  if (ct.mode === 'AMOUNT') contingency = roundMoney(ct.amount);
  if (ct.mode === 'RATE') contingency = roundMoney((ct.base === 'DIRECT' ? directTotal : directTotal.add(indirectTotal)).mul(assertRateValue(ct.rate, 'Tỷ lệ dự phòng', false)));
  if (contingency.isNegative()) throw new CalculationError('Dự phòng không được âm');
  const totalCost = directTotal.add(indirectTotal).add(contingency);

  // 4. Phân bổ phần ngoài BOQ vào dòng
  const allocated = lines.map(() => zero());
  const addAlloc = (amount: Decimal, idx: number[]) => {
    if (amount.isZero() || !idx.length) return;
    const parts = allocateByWeight(amount, idx.map((i) => direct[i]));
    idx.forEach((i, k) => (allocated[i] = allocated[i].add(parts[k])));
  };
  const all = lines.map((_, i) => i);
  const allHasWeight = boqDirect.gt(0);
  let global = indirectTotal.add(contingency);
  for (const c of input.extraCosts.filter((x) => x.kind === 'DIRECT')) {
    const amt = extraAmounts.get(c.id)!;
    if (c.disciplineId) {
      const idx = all.filter((i) => lines[i].disciplineId === c.disciplineId && direct[i].gt(0));
      if (idx.length) {
        addAlloc(amt, idx);
        continue;
      }
      warnings.push({ code: 'DISCIPLINE_COST_UNALLOCATED', message: 'Chi phí trực tiếp gắn bộ môn chưa có dòng BOQ có giá vốn – được phân bổ cho toàn dự án', refs: [c.id] });
    }
    global = global.add(amt);
  }
  if (allHasWeight) addAlloc(global, all.filter((i) => direct[i].gt(0)));
  if (!lines.length) warnings.push({ code: 'NO_LINES', message: 'Chưa có dòng BOQ đủ khối lượng và giá vốn để lập dự toán' });

  // 5. Giá bán từng dòng
  const ONE = new D(1);
  const results: EstimateLineResult[] = [];
  const sell: (Decimal | null)[] = [];
  let noMargin = 0;
  lines.forEach((l, i) => {
    const full = direct[i].add(allocated[i]);
    let applied: Decimal | null = null;
    let source: EstimateLineResult['marginSource'] = 'NONE';
    let unit: Decimal | null = null;
    if (l.unitSellPriceOverride !== null && l.unitSellPriceOverride !== undefined && l.unitSellPriceOverride !== '') {
      unit = toD(l.unitSellPriceOverride, 'Đơn giá bán').toDecimalPlaces(ROUNDING.MONEY_DP, D.ROUND_HALF_UP);
      if (unit.isNegative()) throw new CalculationError('Đơn giá bán không được âm');
      source = 'MANUAL_PRICE';
    } else {
      if (catMargins.has(l.categoryId)) [applied, source] = [catMargins.get(l.categoryId)!, 'CATEGORY'];
      else if (discMargins.has(l.disciplineId)) [applied, source] = [discMargins.get(l.disciplineId)!, 'DISCIPLINE'];
      else if (target !== null) [applied, source] = [target, 'PROJECT'];
      if (applied !== null) unit = qty[i].isZero() ? zero() : full.div(qty[i]).div(ONE.sub(applied)).toDecimalPlaces(ROUNDING.MONEY_DP, D.ROUND_HALF_UP);
      else noMargin++;
    }
    const amount = unit === null ? null : roundMoney(qty[i].mul(unit));
    sell.push(amount);
    results.push({
      id: l.id, disciplineId: l.disciplineId, categoryId: l.categoryId, itemType: l.itemType,
      quantity: s(qty[i]), directCost: s(direct[i]), allocatedCost: s(allocated[i]), fullCost: s(full),
      appliedMargin: rateStr(applied), marginSource: source, unitSellPrice: unit === null ? null : s(unit), sellAmount: amount === null ? null : s(amount),
      discount: '0', netAmount: null, taxRate: null, taxConfigured: false, vat: null, profit: null, actualMargin: null, belowTarget: false,
    });
  });
  if (noMargin) warnings.push({ code: 'NO_MARGIN', message: `${noMargin} dòng chưa có margin (chưa nhập margin mục tiêu / bộ môn / nhóm) – chưa có giá bán` });

  // 6. Chiết khấu
  const priced = all.filter((i) => sell[i] !== null);
  const sellBeforeDiscount = priced.reduce((a, i) => a.add(sell[i]!), zero());
  const dRate = input.discountRate === null || input.discountRate === undefined || input.discountRate === '' ? null : assertRateValue(input.discountRate, 'Tỷ lệ chiết khấu', true);
  const discountRateAmount = dRate ? roundMoney(sellBeforeDiscount.mul(dRate)) : zero();
  const discountFixedAmount = input.discountAmount === null || input.discountAmount === undefined || input.discountAmount === '' ? zero() : roundMoney(input.discountAmount);
  if (discountFixedAmount.isNegative()) throw new CalculationError('Số tiền giảm giá không được âm');
  const discountTotal = discountRateAmount.add(discountFixedAmount);
  if (discountTotal.gt(sellBeforeDiscount)) throw new CalculationError('Tổng chiết khấu / giảm giá vượt quá giá bán');
  const lineDiscounts = priced.length && sellBeforeDiscount.gt(0) ? allocateByWeight(discountTotal, priced.map((i) => sell[i]!)) : priced.map(() => zero());
  priced.forEach((i, k) => {
    const r = results[i];
    const net = sell[i]!.sub(lineDiscounts[k]);
    const full = toD(r.fullCost);
    r.discount = s(lineDiscounts[k]);
    r.netAmount = s(net);
    r.profit = s(net.sub(full));
    r.actualMargin = net.isZero() ? null : rateStr(net.sub(full).div(net));
  });

  // 7. Tổng & margin thực tế
  const sellingPrice = sellBeforeDiscount.sub(discountTotal);
  const pricedCost = priced.reduce((a, i) => a.add(toD(results[i].fullCost)), zero());
  // Lợi nhuận tính trên toàn bộ giá thành; nếu còn dòng chưa có giá bán thì lợi nhuận chưa đầy đủ (đã cảnh báo NO_MARGIN).
  const profit = sellingPrice.sub(noMargin ? pricedCost : totalCost);
  const actualMargin = sellingPrice.isZero() ? null : profit.div(sellingPrice).toDecimalPlaces(ROUNDING.RATE_DP);
  const marginGap = target !== null && actualMargin !== null ? target.sub(actualMargin).toDecimalPlaces(ROUNDING.RATE_DP) : null;
  if (marginGap !== null && marginGap.gt(0)) {
    warnings.push({ code: 'MARGIN_BELOW_TARGET', message: `Margin thực tế ${pct(actualMargin!)} thấp hơn mục tiêu ${pct(target!)} (thiếu ${pct(marginGap)})` });
  }
  if (profit.isNegative() && sellingPrice.gt(0)) warnings.push({ code: 'NEGATIVE_PROFIT', message: 'Giá bán thấp hơn giá thành – dự án lỗ' });

  // Dòng dưới mục tiêu (so với margin mục tiêu áp cho dòng đó)
  const below: string[] = [];
  priced.forEach((i) => {
    const r = results[i];
    const l = lines[i];
    const t = catMargins.get(l.categoryId) ?? discMargins.get(l.disciplineId) ?? target;
    if (t !== null && t !== undefined && r.actualMargin !== null && toD(r.actualMargin).lt(t.sub('0.0005'))) {
      r.belowTarget = true;
      below.push(r.id);
    }
  });
  if (below.length) warnings.push({ code: 'LINE_MARGIN_BELOW_TARGET', message: `${below.length} dòng có margin thực tế thấp hơn mục tiêu (do đơn giá bán nhập tay hoặc chiết khấu)`, refs: below });

  // 8. VAT
  const vatGroups = new Map<string, { rate: Decimal | null; base: Decimal }>();
  const noTax: string[] = [];
  priced.forEach((i) => {
    const l = lines[i];
    const r = results[i];
    if (l.taxRate === undefined) {
      noTax.push(r.id);
      return;
    }
    const rate = l.taxRate === null || l.taxRate === '' ? null : assertRateValue(l.taxRate, 'Thuế suất', true);
    const net = toD(r.netAmount!);
    r.taxConfigured = true;
    r.taxRate = rateStr(rate);
    r.vat = s(rate ? roundMoney(net.mul(rate)) : zero());
    const key = l.taxKey ?? (rate === null ? 'KCT' : rate.toFixed());
    const g = vatGroups.get(key) ?? { rate, base: zero() };
    g.base = g.base.add(net);
    vatGroups.set(key, g);
  });
  if (noTax.length) warnings.push({ code: 'TAX_NOT_CONFIGURED', message: `${noTax.length} dòng chưa được gán thuế suất VAT – tổng VAT chưa đầy đủ`, refs: noTax });
  const vatByRate = [...vatGroups.entries()].map(([key, g]) => ({ key, rate: rateStr(g.rate), base: s(g.base), vat: s(g.rate ? roundMoney(g.base.mul(g.rate)) : zero()) }));
  const vatTotal = vatByRate.reduce((a, g) => a.add(g.vat), zero());

  // 9. Phân tích theo nhóm
  const group = (keyOf: (i: number) => string, targetOf?: (key: string) => Decimal | null) => {
    const acc = new Map<string, { direct: Decimal; full: Decimal; sell: Decimal; net: Decimal; lines: number }>();
    all.forEach((i) => {
      const k = keyOf(i);
      const g = acc.get(k) ?? { direct: zero(), full: zero(), sell: zero(), net: zero(), lines: 0 };
      g.direct = g.direct.add(direct[i]);
      g.full = g.full.add(toD(results[i].fullCost));
      if (sell[i] !== null) {
        g.sell = g.sell.add(sell[i]!);
        g.net = g.net.add(toD(results[i].netAmount!));
      }
      g.lines++;
      acc.set(k, g);
    });
    const out: Record<string, GroupFinance> = {};
    for (const [k, g] of acc) {
      const p = g.net.sub(g.full);
      const t = targetOf ? targetOf(k) : null;
      out[k] = {
        directCost: s(g.direct), fullCost: s(g.full), sellAmount: s(g.sell), netAmount: s(g.net), profit: s(p),
        actualMargin: g.net.isZero() ? null : rateStr(p.div(g.net)), targetMargin: rateStr(t ?? null),
        costShare: totalCost.isZero() ? null : rateStr(g.full.div(totalCost)), lines: g.lines,
      };
    }
    return out;
  };
  const byDiscipline = group((i) => lines[i].disciplineId, (k) => discMargins.get(k) ?? target);
  const byCategory = group((i) => lines[i].categoryId, (k) => catMargins.get(k) ?? null);
  const groupsBelow = Object.entries(byDiscipline).filter(([, g]) => g.targetMargin !== null && g.actualMargin !== null && toD(g.actualMargin).lt(toD(g.targetMargin).sub('0.0005')));
  if (groupsBelow.length) warnings.push({ code: 'GROUP_MARGIN_BELOW_TARGET', message: `${groupsBelow.length} bộ môn có margin thực tế thấp hơn mục tiêu`, refs: groupsBelow.map(([k]) => k) });

  return {
    boqDirect: s(boqDirect), extraDirect: s(extraDirect), directTotal: s(directTotal), indirectTotal: s(indirectTotal),
    contingency: s(contingency), totalCost: s(totalCost),
    extraCosts: input.extraCosts.map((c) => ({ id: c.id, amount: s(extraAmounts.get(c.id)!) })),
    sellBeforeDiscount: s(sellBeforeDiscount), discountRateAmount: s(discountRateAmount), discountFixedAmount: s(discountFixedAmount),
    discountTotal: s(discountTotal), sellingPrice: s(sellingPrice), profit: s(profit), actualMargin: rateStr(actualMargin),
    targetMargin: rateStr(target), marginGap: rateStr(marginGap), vatTotal: s(vatTotal), vatByRate, vatComplete: noTax.length === 0,
    totalPayment: s(sellingPrice.add(vatTotal)), lines: results, incompleteLineIds, byDiscipline, byCategory,
    byItemType: group((i) => lines[i].itemType), bySupplier: group((i) => lines[i].supplierName || 'Chưa xác định NCC'), warnings,
  };
}

function pct(d: Decimal) {
  return `${d.mul(100).toDecimalPlaces(2).toFixed()}%`;
}
