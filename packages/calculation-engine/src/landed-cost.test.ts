import { describe, expect, it } from 'vitest';
import { CalculationError, landedCost } from './index';

const base = { priceIncludesVat: false, vatRate: '0.08', shippingIncludedInPrice: false } as const;

describe('Giá vốn thực tế – Phần 6.3', () => {
  it('giá mua chưa VAT: giữ nguyên', () => {
    const r = landedCost({ ...base, purchasePrice: '1250000', basis: 'EX_VAT' });
    expect(r.unitCost).toBe('1250000');
    expect(r.vatPerUnit).toBe('100000');
  });
  it('giá đã VAT 8% (như file SatiGroup 1.250.000 × 1,08): tách đúng giá chưa VAT', () => {
    const r = landedCost({ ...base, purchasePrice: '1350000', priceIncludesVat: true, basis: 'EX_VAT' });
    expect(r.priceExVat).toBe('1250000');
    expect(r.unitCost).toBe('1250000');
  });
  it('cơ sở đã VAT: giá vốn gồm VAT', () => {
    const r = landedCost({ ...base, purchasePrice: '1250000', basis: 'INC_VAT' });
    expect(r.unitCost).toBe('1350000');
  });
  it('kèm vận chuyển: cộng vận chuyển một lần', () => {
    const r = landedCost({ ...base, purchasePrice: '1000000', shippingPerUnit: '20000', basis: 'WITH_SHIPPING' });
    expect(r.unitCost).toBe('1020000');
  });
  it('chặn cộng trùng vận chuyển', () => {
    expect(() => landedCost({ ...base, purchasePrice: '1000000', shippingPerUnit: '20000', shippingIncludedInPrice: true, basis: 'WITH_SHIPPING' })).toThrow(/cộng trùng/);
    expect(() => landedCost({ ...base, purchasePrice: '1000000', shippingPerUnit: '1', shippingIncludedInPrice: true, basis: 'DELIVERED_SITE' })).toThrow(/cộng trùng/);
    expect(() => landedCost({ ...base, purchasePrice: '1000000', shippingPerUnit: '20000', basis: 'EX_VAT' })).toThrow(CalculationError);
  });
  it('giao đến công trình yêu cầu giá đã gồm vận chuyển', () => {
    expect(() => landedCost({ ...base, purchasePrice: '1', basis: 'DELIVERED_SITE' })).toThrow(CalculationError);
    expect(landedCost({ ...base, purchasePrice: '500000', shippingIncludedInPrice: true, basis: 'DELIVERED_SITE' }).unitCost).toBe('500000');
  });
  it('chiết khấu theo tỷ lệ áp dụng trước khi tách VAT', () => {
    const r = landedCost({ ...base, purchasePrice: '1080000', priceIncludesVat: true, discount: { mode: 'RATE', value: '0.1' }, basis: 'EX_VAT' });
    expect(r.netQuotedPrice).toBe('972000');
    expect(r.unitCost).toBe('900000');
  });
  it('lỗi dữ liệu: giá đã VAT mà không có thuế suất, chiết khấu vượt giá, thuế suất 8 thay vì 0.08', () => {
    expect(() => landedCost({ ...base, vatRate: null, purchasePrice: '1', priceIncludesVat: true, basis: 'EX_VAT' })).toThrow(CalculationError);
    expect(() => landedCost({ ...base, purchasePrice: '100', discount: { mode: 'AMOUNT', value: '101' }, basis: 'EX_VAT' })).toThrow(CalculationError);
    expect(() => landedCost({ ...base, vatRate: '8', purchasePrice: '100', basis: 'EX_VAT' })).toThrow(CalculationError);
  });
  it('không chịu thuế: VAT = 0', () => {
    expect(landedCost({ ...base, vatRate: null, purchasePrice: '100', basis: 'INC_VAT' }).unitCost).toBe('100');
  });
  it('làm tròn đơn giá 4 chữ số thập phân', () => {
    const r = landedCost({ ...base, purchasePrice: '100', priceIncludesVat: true, basis: 'EX_VAT' });
    expect(r.unitCost).toBe('92.5926');
  });
});
