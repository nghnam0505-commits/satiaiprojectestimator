import Decimal from 'decimal.js';

/**
 * Bản Decimal riêng của engine: độ chính xác 40 chữ số, làm tròn ROUND_HALF_UP
 * (quy tắc làm tròn thông dụng trong kế toán Việt Nam).
 */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type D = Decimal;
export type DecimalInput = string | number | Decimal;

export function toD(value: DecimalInput, field = 'giá trị'): Decimal {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new CalculationError(`${field} không phải số hợp lệ`);
  }
  if (typeof value === 'string' && !/^-?\d+(\.\d+)?$/.test(value.trim())) {
    throw new CalculationError(`${field} không phải số hợp lệ: "${value}"`);
  }
  return new D(typeof value === 'string' ? value.trim() : value);
}

export class CalculationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CalculationError';
  }
}

/** Quy tắc làm tròn đã chốt cho Phase 1 – xem docs/COST_CALCULATION.md. */
export const ROUNDING = {
  /** Số tiền VNĐ (thành tiền, tổng): làm tròn đến đồng. */
  MONEY_DP: 0,
  /** Đơn giá: lưu tối đa 4 chữ số thập phân, làm tròn hiển thị đến đồng. */
  UNIT_PRICE_DP: 4,
  /** Khối lượng: 4 chữ số thập phân. */
  QUANTITY_DP: 4,
  /** Tỷ lệ (margin, VAT, chiết khấu) dạng thập phân 0..1: 6 chữ số. */
  RATE_DP: 6,
} as const;

export function roundMoney(value: DecimalInput): Decimal {
  return toD(value).toDecimalPlaces(ROUNDING.MONEY_DP, D.ROUND_HALF_UP);
}
