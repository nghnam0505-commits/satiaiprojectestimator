import Decimal from 'decimal.js';
import { CalculationError, D, DecimalInput, ROUNDING, toD } from './decimal';

export type CostBasis = 'EX_VAT' | 'INC_VAT' | 'DELIVERED_SITE' | 'WAREHOUSE' | 'WITH_SHIPPING';

export interface LandedCostInput {
  /** Giá mua / đơn vị theo báo giá */
  purchasePrice: DecimalInput;
  /** Giá báo đã gồm VAT hay chưa */
  priceIncludesVat: boolean;
  /** Thuế suất dạng thập phân (0.08); null = không chịu thuế / không xác định */
  vatRate: DecimalInput | null;
  /** Chiết khấu trên giá báo (trước khi tách VAT) */
  discount?: { mode: 'RATE'; value: DecimalInput } | { mode: 'AMOUNT'; value: DecimalInput } | null;
  /** Chi phí vận chuyển phân bổ / đơn vị, CHƯA VAT */
  shippingPerUnit?: DecimalInput;
  /** Giá báo đã bao gồm vận chuyển */
  shippingIncludedInPrice: boolean;
  basis: CostBasis;
}

export interface LandedCostResult {
  quotedPrice: string;
  discountPerUnit: string;
  netQuotedPrice: string;
  priceExVat: string;
  vatPerUnit: string;
  shippingPerUnit: string;
  unitCost: string;
  basis: CostBasis;
  explanation: string[];
}

/**
 * Giá vốn thực tế / đơn vị (Phần 6.3). Thể hiện rõ cấu phần và CHẶN cộng trùng vận chuyển:
 * - DELIVERED_SITE: giá đã gồm vận chuyển ⇒ không được nhập thêm phí vận chuyển.
 * - WITH_SHIPPING / WAREHOUSE: cộng vận chuyển nếu giá chưa gồm; nếu giá đã gồm thì không được nhập thêm.
 * - EX_VAT / INC_VAT: giá mua thuần, không cộng vận chuyển (nhập phí vận chuyển ⇒ báo lỗi, chọn cơ sở khác).
 * - INC_VAT: giá vốn gồm VAT (dùng khi VAT đầu vào không được khấu trừ); các cơ sở khác dùng giá chưa VAT.
 */
export function landedCost(input: LandedCostInput): LandedCostResult {
  const quoted = toD(input.purchasePrice, 'Giá mua');
  if (quoted.isNegative()) throw new CalculationError('Giá mua không được âm');
  const shipping = toD(input.shippingPerUnit ?? 0, 'Phí vận chuyển');
  if (shipping.isNegative()) throw new CalculationError('Phí vận chuyển không được âm');
  const vat = input.vatRate === null || input.vatRate === undefined ? null : toD(input.vatRate, 'Thuế suất');
  if (vat && (vat.isNegative() || vat.gt(1))) throw new CalculationError('Thuế suất phải từ 0 đến 1 (ví dụ 0.08)');
  if (input.priceIncludesVat && vat === null) {
    throw new CalculationError('Giá đã gồm VAT nhưng chưa nhập thuế suất – không tách được giá chưa VAT');
  }

  let discount = new D(0);
  if (input.discount) {
    const v = toD(input.discount.value, 'Chiết khấu');
    if (v.isNegative()) throw new CalculationError('Chiết khấu không được âm');
    if (input.discount.mode === 'RATE') {
      if (v.gt(1)) throw new CalculationError('Tỷ lệ chiết khấu phải từ 0 đến 1');
      discount = quoted.mul(v);
    } else {
      discount = v;
    }
    if (discount.gt(quoted)) throw new CalculationError('Chiết khấu vượt quá giá mua');
  }
  const net = quoted.sub(discount);
  const exVat = input.priceIncludesVat && vat ? net.div(new D(1).add(vat)) : net;
  const vatAmount = vat ? exVat.mul(vat) : new D(0);
  const explanation: string[] = [`Giá báo ${quoted.toFixed()}${input.priceIncludesVat ? ' (đã VAT)' : ' (chưa VAT)'}`];
  if (!discount.isZero()) explanation.push(`Trừ chiết khấu ${discount.toFixed()}`);
  if (input.priceIncludesVat && vat) explanation.push(`Tách VAT ${vat.mul(100).toFixed()}% ⇒ giá chưa VAT ${round(exVat)}`);

  let shippingAdded = new D(0);
  switch (input.basis) {
    case 'DELIVERED_SITE':
      if (!input.shippingIncludedInPrice) {
        throw new CalculationError('Cơ sở "giao đến công trình" yêu cầu giá báo đã gồm vận chuyển');
      }
      if (!shipping.isZero()) throw new CalculationError('Giá đã gồm vận chuyển – không được cộng thêm phí vận chuyển (cộng trùng)');
      explanation.push('Giá đã gồm vận chuyển đến công trình');
      break;
    case 'WITH_SHIPPING':
    case 'WAREHOUSE':
      if (input.shippingIncludedInPrice) {
        if (!shipping.isZero()) throw new CalculationError('Giá đã gồm vận chuyển – không được cộng thêm phí vận chuyển (cộng trùng)');
        explanation.push('Giá đã gồm vận chuyển');
      } else {
        shippingAdded = shipping;
        explanation.push(`Cộng vận chuyển ${shipping.toFixed()}/đơn vị`);
      }
      break;
    case 'EX_VAT':
    case 'INC_VAT':
      if (!shipping.isZero()) {
        throw new CalculationError('Cơ sở giá mua thuần không gồm vận chuyển – chọn "Giá mua kèm vận chuyển" nếu muốn cộng phí vận chuyển');
      }
      break;
  }

  const base = input.basis === 'INC_VAT' ? exVat.add(vatAmount) : exVat;
  if (input.basis === 'INC_VAT') explanation.push('Giá vốn tính gồm VAT (VAT đầu vào không khấu trừ)');
  const unitCost = base.add(shippingAdded);
  explanation.push(`Giá vốn thực tế ${round(unitCost)}/đơn vị`);

  return {
    quotedPrice: quoted.toFixed(),
    discountPerUnit: round(discount),
    netQuotedPrice: round(net),
    priceExVat: round(exVat),
    vatPerUnit: round(vatAmount),
    shippingPerUnit: round(shippingAdded),
    unitCost: round(unitCost),
    basis: input.basis,
    explanation,
  };
}

function round(d: Decimal): string {
  return d.toDecimalPlaces(ROUNDING.UNIT_PRICE_DP, D.ROUND_HALF_UP).toFixed();
}
