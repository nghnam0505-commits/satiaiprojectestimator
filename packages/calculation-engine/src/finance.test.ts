import { describe, expect, it } from 'vitest';
import {
  applyDiscount, CalculationError, lineAmount, marginShortfall, priceByMargin, profitOf,
  projectCost, quantityFromFactors, roundMoney, sellingPriceFromMargin, vatOf,
} from './index';

describe('Cost Engine – Phần 17.4', () => {
  it('Tổng giá thành ví dụ = 660.000.000', () => {
    const r = projectCost({
      direct: ['500000000', '100000000', '20000000'], // vật tư, nhân công, vận chuyển
      indirect: ['30000000', '10000000'], // quản lý, chi phí khác
    });
    expect(r.directTotal.toString()).toBe('620000000');
    expect(r.indirectTotal.toString()).toBe('40000000');
    expect(r.totalCost.toString()).toBe('660000000');
  });
  it('dự phòng theo tỷ lệ trên chi phí trực tiếp', () => {
    const r = projectCost({ direct: ['1000000'], indirect: ['500000'], contingency: { mode: 'RATE', rate: '0.05', base: 'DIRECT' } });
    expect(r.contingency.toString()).toBe('50000');
    expect(r.totalCost.toString()).toBe('1550000');
  });
  it('dự phòng theo số tiền', () => {
    const r = projectCost({ direct: ['1000000'], indirect: [], contingency: { mode: 'AMOUNT', amount: '123456' } });
    expect(r.totalCost.toString()).toBe('1123456');
  });
});

describe('Margin Engine – Phần 17.5', () => {
  const C = '660000000';
  it('Margin 20%: giá bán 825.000.000, lợi nhuận 165.000.000, margin thực tế 20%', () => {
    const r = priceByMargin(C, '0.2');
    expect(r.sellingPrice.toString()).toBe('825000000');
    expect(r.profit.toString()).toBe('165000000');
    expect(r.actualMargin?.toString()).toBe('0.2');
  });
  it('Margin 0%: giá bán = giá thành', () => {
    const r = priceByMargin(C, 0);
    expect(r.sellingPrice.toString()).toBe(C);
    expect(r.profit.toString()).toBe('0');
  });
  it('Margin 10%: 733.333.333 (làm tròn đến đồng)', () => {
    const r = priceByMargin(C, '0.1');
    expect(r.sellingPrice.toString()).toBe('733333333');
    expect(r.profit.toString()).toBe('73333333');
  });
  it('Margin 50%: giá bán gấp đôi giá thành', () => {
    expect(sellingPriceFromMargin(C, '0.5').toString()).toBe('1320000000');
  });
  it('Margin không hợp lệ: ≥ 100% hoặc âm hoặc không phải số', () => {
    expect(() => sellingPriceFromMargin(C, 1)).toThrow(CalculationError);
    expect(() => sellingPriceFromMargin(C, '1.5')).toThrow(CalculationError);
    expect(() => sellingPriceFromMargin(C, '-0.1')).toThrow(CalculationError);
    expect(() => sellingPriceFromMargin(C, 'abc')).toThrow(CalculationError);
    expect(() => sellingPriceFromMargin(C, Number.NaN)).toThrow(CalculationError);
  });
  it('Không dùng floating-point: 0.1 + 0.2', () => {
    expect(projectCost({ direct: ['0.1', '0.2'], indirect: [] }).directTotal.toString()).toBe('0');
    expect(lineAmount('0.1', '3').toString()).toBe('0');
    expect(lineAmount('3', '0.5').toString()).toBe('2'); // 1.5 -> 2 (ROUND_HALF_UP)
  });
  it('Chiết khấu theo tỷ lệ và cảnh báo margin thấp hơn mục tiêu', () => {
    const base = priceByMargin(C, '0.2');
    const d = applyDiscount(base.sellingPrice, { mode: 'RATE', rate: '0.05' });
    expect(d.discount.toString()).toBe('41250000');
    expect(d.netPrice.toString()).toBe('783750000');
    const after = profitOf(C, d.netPrice);
    expect(after.actualMargin?.toString()).toBe('0.157895');
    expect(marginShortfall('0.2', after)?.toString()).toBe('0.042105');
    expect(marginShortfall('0.2', base)).toBeNull();
  });
  it('Chiết khấu số tiền không được vượt giá bán', () => {
    expect(() => applyDiscount('1000', { mode: 'AMOUNT', amount: '1001' })).toThrow(CalculationError);
  });
  it('VAT cấu hình được, tính riêng; null = không chịu thuế', () => {
    expect(vatOf('825000000', '0.08').vat.toString()).toBe('66000000');
    expect(vatOf('825000000', '0.1').total.toString()).toBe('907500000');
    expect(vatOf('825000000', '0').vat.toString()).toBe('0');
    expect(vatOf('825000000', null).total.toString()).toBe('825000000');
    expect(() => vatOf('1', '1.2')).toThrow(CalculationError);
  });
  it('Làm tròn ROUND_HALF_UP đến đồng', () => {
    expect(roundMoney('1234.5').toString()).toBe('1235');
    expect(roundMoney('1234.4999').toString()).toBe('1234');
  });
  it('Giá bán nhập thủ công: tính lại lợi nhuận và margin thực tế', () => {
    const r = profitOf(C, '800000000');
    expect(r.profit.toString()).toBe('140000000');
    expect(r.actualMargin?.toString()).toBe('0.175');
    expect(marginShortfall('0.2', r)?.toString()).toBe('0.025');
    expect(profitOf(C, '0').actualMargin).toBeNull();
  });
});

describe('Khối lượng – Phần 5.3', () => {
  it('Cáp mạng: 100 điểm × 35 m × 1.10 = 3.850 m', () => {
    expect(quantityFromFactors(['100', '35', '1.10']).toString()).toBe('3850');
  });
  it('từ chối thông số âm', () => {
    expect(() => quantityFromFactors(['10', '-1'])).toThrow(CalculationError);
  });
});
