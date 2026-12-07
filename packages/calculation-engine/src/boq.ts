import Decimal from 'decimal.js';
import { CalculationError, D, DecimalInput, ROUNDING, roundMoney, toD } from './decimal';

/**
 * Công thức khối lượng BOQ (Phần 5.3 Master Prompt).
 * Lưu loại công thức + thông số đầu vào để người dùng kiểm tra lại.
 * Hệ số dự phòng/hao hụt KHÔNG mặc định: nếu dùng hệ số ≠ 1 thì người dùng phải xác nhận.
 */
export const QUANTITY_FORMULAS = {
  MANUAL: { label: 'Nhập thủ công', params: ['quantity'] },
  L_W: { label: 'Dài × Rộng', params: ['length', 'width'] },
  L_W_H: { label: 'Dài × Rộng × Cao', params: ['length', 'width', 'height'] },
  QTY_X_POSITIONS: { label: 'Số lượng × Số vị trí', params: ['quantityPerPosition', 'positions'] },
  POINTS_X_NORM: { label: 'Số điểm × Định mức', params: ['points', 'normPerPoint'] },
  DRAWING: { label: 'Khối lượng theo bản vẽ', params: ['quantity'] },
} as const;
export type QuantityFormulaType = keyof typeof QUANTITY_FORMULAS;

export const FORMULA_PARAM_LABELS: Record<string, string> = {
  quantity: 'Khối lượng',
  length: 'Dài',
  width: 'Rộng',
  height: 'Cao',
  quantityPerPosition: 'Số lượng / vị trí',
  positions: 'Số vị trí',
  points: 'Số điểm',
  normPerPoint: 'Định mức / điểm',
};

export interface QuantityFormulaInput {
  type: QuantityFormulaType;
  params: Record<string, DecimalInput | null | undefined>;
  /** Hệ số dự phòng / hao hụt (vd. 1.10). Bỏ trống = không áp dụng. */
  factor?: DecimalInput | null;
  /** Người dùng đã xác nhận áp dụng hệ số. Bắt buộc khi hệ số ≠ 1. */
  factorConfirmed?: boolean;
}

export interface QuantityFormulaResult {
  quantity: string;
  /** Diễn giải dạng "100 × 35 × 1.1 = 3850" */
  expression: string;
}

function fmt(d: Decimal) {
  return d.toFixed();
}

export function evaluateQuantity(input: QuantityFormulaInput): QuantityFormulaResult {
  const def = QUANTITY_FORMULAS[input.type];
  if (!def) throw new CalculationError('Loại công thức khối lượng không hợp lệ');
  const values = def.params.map((p) => {
    const raw = input.params[p];
    if (raw === null || raw === undefined || raw === '') throw new CalculationError(`Thiếu thông số "${FORMULA_PARAM_LABELS[p] ?? p}"`);
    const d = toD(raw, FORMULA_PARAM_LABELS[p] ?? p);
    if (d.isNegative()) throw new CalculationError(`"${FORMULA_PARAM_LABELS[p] ?? p}" không được âm`);
    return d;
  });
  let q = values.reduce((a, v) => a.mul(v), new D(1));
  const parts = values.map(fmt);
  if (input.factor !== null && input.factor !== undefined && input.factor !== '') {
    const f = toD(input.factor, 'Hệ số dự phòng');
    if (f.lte(0)) throw new CalculationError('Hệ số dự phòng phải lớn hơn 0');
    if (!f.eq(1) && !input.factorConfirmed) {
      throw new CalculationError('Hệ số dự phòng/hao hụt phải được người dùng xác nhận trước khi áp dụng');
    }
    if (!f.eq(1)) {
      q = q.mul(f);
      parts.push(fmt(f));
    }
  }
  const quantity = q.toDecimalPlaces(ROUNDING.QUANTITY_DP);
  // Một thông số, không hệ số (nhập tay / theo bản vẽ) → không có phép tính để diễn giải.
  if (parts.length === 1) return { quantity: quantity.toFixed(), expression: quantity.toFixed() };
  return { quantity: quantity.toFixed(), expression: `${parts.join(' × ')} = ${quantity.toFixed()}` };
}

/** Thành tiền giá vốn của dòng. Thiếu số lượng hoặc giá vốn → null (không coi là 0). */
export function boqLineCost(quantity: DecimalInput | null | undefined, unitCost: DecimalInput | null | undefined): string | null {
  if (quantity === null || quantity === undefined || unitCost === null || unitCost === undefined) return null;
  const q = toD(quantity, 'Số lượng');
  const p = toD(unitCost, 'Giá vốn');
  if (q.isNegative() || p.isNegative()) throw new CalculationError('Số lượng và giá vốn không được âm');
  return roundMoney(q.mul(p)).toFixed(0);
}

export interface BoqLineForSummary {
  disciplineId: string;
  categoryId: string;
  quantity: DecimalInput | null;
  unitCost: DecimalInput | null;
}
export interface GroupTotal {
  total: string;
  lines: number;
  /** Số dòng chưa đủ dữ liệu (thiếu số lượng hoặc giá vốn) – tổng chưa đầy đủ */
  incompleteLines: number;
}
export interface BoqSummary {
  total: GroupTotal;
  byDiscipline: Record<string, GroupTotal>;
  byCategory: Record<string, GroupTotal>;
}

/** Tổng theo nhóm, bộ môn và toàn BOQ. Dòng thiếu dữ liệu được đếm riêng, không cộng như 0 một cách âm thầm. */
export function summarizeBoq(lines: BoqLineForSummary[]): BoqSummary {
  const acc = () => ({ total: new D(0), lines: 0, incompleteLines: 0 });
  const total = acc();
  const byD = new Map<string, ReturnType<typeof acc>>();
  const byC = new Map<string, ReturnType<typeof acc>>();
  for (const l of lines) {
    const amount = boqLineCost(l.quantity, l.unitCost);
    for (const g of [total, get(byD, l.disciplineId, acc), get(byC, l.categoryId, acc)]) {
      g.lines++;
      if (amount === null) g.incompleteLines++;
      else g.total = g.total.add(amount);
    }
  }
  const out = (g: ReturnType<typeof acc>): GroupTotal => ({ total: g.total.toFixed(0), lines: g.lines, incompleteLines: g.incompleteLines });
  return {
    total: out(total),
    byDiscipline: Object.fromEntries([...byD].map(([k, v]) => [k, out(v)])),
    byCategory: Object.fromEntries([...byC].map(([k, v]) => [k, out(v)])),
  };
}

function get<K, V>(m: Map<K, V>, k: K, make: () => V): V {
  let v = m.get(k);
  if (!v) m.set(k, (v = make()));
  return v;
}
