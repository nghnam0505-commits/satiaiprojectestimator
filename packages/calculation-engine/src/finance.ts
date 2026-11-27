import Decimal from 'decimal.js';
import { CalculationError, D, DecimalInput, ROUNDING, roundMoney, toD } from './decimal';

/** Thành tiền = Số lượng × Đơn giá, làm tròn đến đồng. */
export function lineAmount(quantity: DecimalInput, unitPrice: DecimalInput): Decimal {
  const q = toD(quantity, 'Số lượng');
  const p = toD(unitPrice, 'Đơn giá');
  if (q.isNegative()) throw new CalculationError('Số lượng không được âm');
  if (p.isNegative()) throw new CalculationError('Đơn giá không được âm');
  return roundMoney(q.mul(p));
}

export function sum(values: DecimalInput[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.add(toD(v)), new D(0));
}

export interface ProjectCostInput {
  /** Các khoản chi phí trực tiếp (vật tư, thiết bị, nhân công, vận chuyển trực tiếp...). */
  direct: DecimalInput[];
  /** Các khoản chi phí gián tiếp (quản lý, khảo sát, đi lại...). */
  indirect: DecimalInput[];
  /** Dự phòng: số tiền cố định HOẶC tỷ lệ trên một cơ sở người dùng chọn. */
  contingency?:
    | { mode: 'AMOUNT'; amount: DecimalInput }
    | { mode: 'RATE'; rate: DecimalInput; base: 'DIRECT' | 'DIRECT_AND_INDIRECT' };
}

export interface ProjectCostResult {
  directTotal: Decimal;
  indirectTotal: Decimal;
  contingency: Decimal;
  totalCost: Decimal;
}

/** Tổng giá thành = Trực tiếp + Gián tiếp + Dự phòng (Phần 7.4). */
export function projectCost(input: ProjectCostInput): ProjectCostResult {
  const directTotal = roundMoney(sum(input.direct));
  const indirectTotal = roundMoney(sum(input.indirect));
  if (directTotal.isNegative() || indirectTotal.isNegative()) {
    throw new CalculationError('Tổng chi phí không được âm');
  }
  let contingency = new D(0);
  const c = input.contingency;
  if (c?.mode === 'AMOUNT') {
    contingency = roundMoney(c.amount);
  } else if (c?.mode === 'RATE') {
    const rate = assertRate(c.rate, 'Tỷ lệ dự phòng', { allowOne: false });
    const base = c.base === 'DIRECT' ? directTotal : directTotal.add(indirectTotal);
    contingency = roundMoney(base.mul(rate));
  }
  if (contingency.isNegative()) throw new CalculationError('Dự phòng không được âm');
  return { directTotal, indirectTotal, contingency, totalCost: directTotal.add(indirectTotal).add(contingency) };
}

function assertRate(rate: DecimalInput, field: string, opts: { allowOne: boolean }): Decimal {
  const r = toD(rate, field);
  if (r.isNegative()) throw new CalculationError(`${field} không được âm`);
  if (opts.allowOne ? r.gt(1) : r.gte(1)) {
    throw new CalculationError(`${field} phải nhỏ hơn ${opts.allowOne ? 'hoặc bằng ' : ''}100%`);
  }
  return r;
}

/**
 * Giá bán chưa VAT theo phương pháp MARGIN (Phần 8.1): S = C / (1 - M).
 * M là tỷ lệ thập phân (0.2 = 20%). Không cho phép M ≥ 100% hoặc M < 0.
 */
export function sellingPriceFromMargin(cost: DecimalInput, margin: DecimalInput): Decimal {
  const c = toD(cost, 'Giá thành');
  if (c.isNegative()) throw new CalculationError('Giá thành không được âm');
  const m = assertRate(margin, 'Margin', { allowOne: false });
  return roundMoney(c.div(new D(1).sub(m)));
}

export interface ProfitResult {
  cost: Decimal;
  sellingPrice: Decimal;
  profit: Decimal;
  /** Margin thực tế = P / S (tỷ lệ thập phân, 6 chữ số). null nếu giá bán = 0. */
  actualMargin: Decimal | null;
}

export function profitOf(cost: DecimalInput, sellingPrice: DecimalInput): ProfitResult {
  const c = toD(cost, 'Giá thành');
  const s = toD(sellingPrice, 'Giá bán');
  if (s.isNegative()) throw new CalculationError('Giá bán không được âm');
  const profit = s.sub(c);
  const actualMargin = s.isZero() ? null : profit.div(s).toDecimalPlaces(ROUNDING.RATE_DP);
  return { cost: c, sellingPrice: s, profit, actualMargin };
}

/** Tính trọn gói từ giá thành và margin mục tiêu. */
export function priceByMargin(cost: DecimalInput, margin: DecimalInput): ProfitResult {
  return profitOf(cost, sellingPriceFromMargin(cost, margin));
}

export type Discount = { mode: 'RATE'; rate: DecimalInput } | { mode: 'AMOUNT'; amount: DecimalInput };

/** Áp dụng chiết khấu khách hàng lên giá bán chưa VAT. */
export function applyDiscount(sellingPrice: DecimalInput, discount: Discount): { discount: Decimal; netPrice: Decimal } {
  const s = toD(sellingPrice, 'Giá bán');
  const amount =
    discount.mode === 'RATE'
      ? roundMoney(s.mul(assertRate(discount.rate, 'Tỷ lệ chiết khấu', { allowOne: true })))
      : roundMoney(discount.amount);
  if (amount.isNegative()) throw new CalculationError('Chiết khấu không được âm');
  if (amount.gt(s)) throw new CalculationError('Chiết khấu vượt quá giá bán');
  return { discount: amount, netPrice: s.sub(amount) };
}

/**
 * VAT tính riêng, KHÔNG gộp vào giá vốn/lợi nhuận. Thuế suất do người dùng cấu hình theo dòng/nhóm;
 * engine không giả định 8% hay 10%. `rate = null` nghĩa là không chịu thuế.
 */
export function vatOf(amountBeforeVat: DecimalInput, rate: DecimalInput | null): { vat: Decimal; total: Decimal } {
  const a = toD(amountBeforeVat, 'Số tiền trước thuế');
  if (rate === null) return { vat: new D(0), total: a };
  const r = assertRate(rate, 'Thuế suất', { allowOne: true });
  const vat = roundMoney(a.mul(r));
  return { vat, total: a.add(vat) };
}

/** Cảnh báo khi margin thực tế thấp hơn mục tiêu (Phần 8.2). */
export function marginShortfall(targetMargin: DecimalInput, actual: ProfitResult): Decimal | null {
  if (actual.actualMargin === null) return toD(targetMargin);
  const diff = toD(targetMargin).sub(actual.actualMargin);
  return diff.gt(0) ? diff : null;
}

/**
 * Khối lượng theo tích các hệ số (ví dụ 100 điểm × 35 m/điểm × 1.10 dự phòng).
 * Hệ số dự phòng do người dùng nhập, không mặc định.
 */
export function quantityFromFactors(factors: DecimalInput[]): Decimal {
  if (factors.length === 0) throw new CalculationError('Cần ít nhất một thông số');
  const q = factors.reduce<Decimal>((acc, f, i) => {
    const d = toD(f, `Thông số ${i + 1}`);
    if (d.isNegative()) throw new CalculationError('Thông số khối lượng không được âm');
    return acc.mul(d);
  }, new D(1));
  return q.toDecimalPlaces(ROUNDING.QUANTITY_DP);
}
