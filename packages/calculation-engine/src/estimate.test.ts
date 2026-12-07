import { describe, expect, it } from 'vitest';
import { allocateByWeight, computeEstimate, type EstimateInput, type EstimateLineInput } from './estimate';

const line = (id: string, directCost: string | null, extra: Partial<EstimateLineInput> = {}): EstimateLineInput => ({
  id, disciplineId: 'D1', categoryId: 'C1', itemType: 'MATERIAL', quantity: '1', directCost, taxRate: '0.08', ...extra,
});
const base = (over: Partial<EstimateInput> = {}): EstimateInput => ({
  lines: [line('vt', '500000000'), line('nc', '100000000', { itemType: 'LABOR', categoryId: 'C2' })],
  extraCosts: [
    { id: 'vc', kind: 'DIRECT', mode: 'AMOUNT', amount: '20000000' },
    { id: 'ql', kind: 'INDIRECT', mode: 'AMOUNT', amount: '30000000' },
    { id: 'khac', kind: 'INDIRECT', mode: 'AMOUNT', amount: '10000000' },
  ],
  contingency: { mode: 'NONE' },
  targetMargin: '0.2',
  ...over,
});

describe('allocateByWeight', () => {
  it('tổng phân bổ luôn khớp đến đồng', () => {
    expect(allocateByWeight('100', ['1', '1', '1']).map(String)).toEqual(['34', '33', '33']);
    const parts = allocateByWeight('1000001', ['3', '7', '11']);
    expect(parts.reduce((a, x) => a + Number(x), 0)).toBe(1000001);
  });
  it('không có cơ sở phân bổ → báo lỗi', () => {
    expect(() => allocateByWeight('10', ['0', '0'])).toThrow('cơ sở');
  });
});

describe('computeEstimate – Phần 17.4 / 17.5', () => {
  it('500 + 100 + 20 + 30 + 10 triệu = 660 triệu; margin 20% → 825 triệu, lãi 165 triệu', () => {
    const r = computeEstimate(base());
    expect(r).toMatchObject({ boqDirect: '600000000', extraDirect: '20000000', directTotal: '620000000', indirectTotal: '40000000', totalCost: '660000000' });
    expect(r.sellingPrice).toBe('825000000');
    expect(r.profit).toBe('165000000');
    expect(r.actualMargin).toBe('0.2');
    expect(r.marginGap).toBe('0');
    expect(r.lines.find((l) => l.id === 'vt')).toMatchObject({ allocatedCost: '50000000', fullCost: '550000000', unitSellPrice: '687500000', marginSource: 'PROJECT' });
    expect(r.warnings).toEqual([]);
  });
  it('margin 0% / 10% / 50%', () => {
    expect(computeEstimate(base({ targetMargin: '0' })).sellingPrice).toBe('660000000');
    expect(computeEstimate(base({ targetMargin: '0.1' })).sellingPrice).toBe('733333333'); // 611.111.111 + 122.222.222 (làm tròn đơn giá từng dòng)
    expect(computeEstimate(base({ targetMargin: '0.5' })).sellingPrice).toBe('1320000000');
  });
  it('margin không hợp lệ (≥100%, âm, chữ) bị từ chối', () => {
    expect(() => computeEstimate(base({ targetMargin: '1' }))).toThrow('100%');
    expect(() => computeEstimate(base({ targetMargin: '-0.1' }))).toThrow('âm');
    expect(() => computeEstimate(base({ targetMargin: 'abc' }))).toThrow('số hợp lệ');
  });
  it('chưa nhập margin → không có giá bán, cảnh báo', () => {
    const r = computeEstimate(base({ targetMargin: null }));
    expect(r.sellingPrice).toBe('0');
    expect(r.lines[0].unitSellPrice).toBeNull();
    expect(r.warnings.map((w) => w.code)).toContain('NO_MARGIN');
  });
});

describe('computeEstimate – margin theo bộ môn / nhóm / giá nhập tay', () => {
  it('ưu tiên margin nhóm → bộ môn → dự án', () => {
    const r = computeEstimate(base({ disciplineMargins: { D1: '0.25' }, categoryMargins: { C2: '0.1' } }));
    expect(r.lines.find((l) => l.id === 'vt')).toMatchObject({ marginSource: 'DISCIPLINE', appliedMargin: '0.25', unitSellPrice: '733333333' });
    expect(r.lines.find((l) => l.id === 'nc')).toMatchObject({ marginSource: 'CATEGORY', appliedMargin: '0.1', unitSellPrice: '122222222' });
  });
  it('đơn giá bán nhập tay → tính lại lợi nhuận, cảnh báo margin thấp hơn mục tiêu', () => {
    const r = computeEstimate(base({ lines: [line('vt', '500000000', { unitSellPriceOverride: '600000000' }), line('nc', '100000000', { categoryId: 'C2' })] }));
    const vt = r.lines.find((l) => l.id === 'vt')!;
    expect(vt).toMatchObject({ marginSource: 'MANUAL_PRICE', sellAmount: '600000000', profit: '50000000', belowTarget: true });
    expect(r.sellingPrice).toBe('737500000');
    expect(r.profit).toBe('77500000');
    expect(r.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(['MARGIN_BELOW_TARGET', 'LINE_MARGIN_BELOW_TARGET']));
  });
  it('làm tròn đơn giá bán đến đồng, thành tiền = SL × đơn giá', () => {
    const r = computeEstimate({ lines: [line('a', '100', { quantity: '3' })], extraCosts: [], contingency: { mode: 'NONE' }, targetMargin: '0.2' });
    expect(r.lines[0]).toMatchObject({ unitSellPrice: '42', sellAmount: '126' });
  });
});

describe('computeEstimate – chi phí, dự phòng, phân bổ', () => {
  it('gián tiếp theo % tổng trực tiếp; dự phòng % trên trực tiếp + gián tiếp', () => {
    const r = computeEstimate(base({
      extraCosts: [{ id: 'ql', kind: 'INDIRECT', mode: 'RATE', rate: '0.05', base: 'DIRECT_TOTAL' }],
      contingency: { mode: 'RATE', rate: '0.03', base: 'DIRECT_AND_INDIRECT' },
    }));
    expect(r.indirectTotal).toBe('30000000');
    expect(r.contingency).toBe('18900000');
    expect(r.totalCost).toBe('648900000');
    expect(r.lines.reduce((a, l) => a + Number(l.fullCost), 0)).toBe(648900000);
  });
  it('chi phí trực tiếp gắn bộ môn chỉ phân bổ vào dòng của bộ môn đó', () => {
    const r = computeEstimate(base({
      lines: [line('a', '100000'), line('b', '100000', { disciplineId: 'D2' })],
      extraCosts: [{ id: 'may', kind: 'DIRECT', disciplineId: 'D2', mode: 'AMOUNT', amount: '50000' }],
    }));
    expect(r.lines.find((l) => l.id === 'a')!.allocatedCost).toBe('0');
    expect(r.lines.find((l) => l.id === 'b')!.allocatedCost).toBe('50000');
    expect(r.byDiscipline.D2.fullCost).toBe('150000');
  });
  it('dòng thiếu khối lượng hoặc giá vốn không tính vào dự toán và được cảnh báo', () => {
    const r = computeEstimate(base({ lines: [line('vt', '500000000'), line('x', null), line('y', '1', { quantity: null })], extraCosts: [] }));
    expect(r.incompleteLineIds).toEqual(['x', 'y']);
    expect(r.totalCost).toBe('500000000');
    expect(r.warnings[0].code).toBe('INCOMPLETE_LINES');
  });
});

describe('computeEstimate – chiết khấu và VAT', () => {
  it('chiết khấu 5% + giảm 1.000.000, phân bổ về dòng khớp tổng', () => {
    const r = computeEstimate(base({ discountRate: '0.05', discountAmount: '1000000' }));
    expect(r.discountRateAmount).toBe('41250000');
    expect(r.discountTotal).toBe('42250000');
    expect(r.sellingPrice).toBe('782750000');
    expect(r.lines.reduce((a, l) => a + Number(l.discount), 0)).toBe(42250000);
    expect(r.profit).toBe('122750000');
    expect(r.actualMargin).toBe('0.156819');
    expect(r.warnings.map((w) => w.code)).toContain('MARGIN_BELOW_TARGET');
  });
  it('chiết khấu vượt giá bán bị từ chối', () => {
    expect(() => computeEstimate(base({ discountAmount: '900000000' }))).toThrow('vượt');
  });
  it('VAT theo từng dòng: 8%, 10%, không chịu thuế, chưa cấu hình', () => {
    const r = computeEstimate({
      lines: [
        line('a', '800', { taxRate: '0.08', taxKey: 'VAT8' }),
        line('b', '800', { taxRate: '0.1', taxKey: 'VAT10' }),
        line('c', '800', { taxRate: null, taxKey: 'KCT' }),
        line('d', '800', { taxRate: undefined }),
      ],
      extraCosts: [], contingency: { mode: 'NONE' }, targetMargin: '0.2',
    });
    expect(r.sellingPrice).toBe('4000');
    expect(r.vatByRate).toEqual([
      { key: 'VAT8', rate: '0.08', base: '1000', vat: '80' },
      { key: 'VAT10', rate: '0.1', base: '1000', vat: '100' },
      { key: 'KCT', rate: null, base: '1000', vat: '0' },
    ]);
    expect(r.vatTotal).toBe('180');
    expect(r.vatComplete).toBe(false);
    expect(r.totalPayment).toBe('4180');
    expect(r.warnings.map((w) => w.code)).toContain('TAX_NOT_CONFIGURED');
    // VAT không làm thay đổi giá vốn và lợi nhuận
    expect(r.profit).toBe('800');
  });
  it('phân tích tỷ trọng chi phí theo bộ môn, loại dòng, NCC', () => {
    const r = computeEstimate(base({ lines: [line('vt', '500000000', { supplierName: 'NCC A' }), line('nc', '100000000', { itemType: 'LABOR', disciplineId: 'D2' })] }));
    expect(r.byDiscipline.D1.costShare).toBe('0.833333');
    expect(r.byItemType.LABOR.fullCost).toBe('110000000');
    expect(r.bySupplier['NCC A'].directCost).toBe('500000000');
    expect(r.bySupplier['Chưa xác định NCC'].lines).toBe(1);
  });
});
