import { describe, expect, it } from 'vitest';
import { boqRowsToTsv, parseBoqPaste } from './boq';
import { parseQty } from './format';

describe('parseQty', () => {
  it('hiểu số kiểu Việt Nam và số thập phân một dấu chấm', () => {
    expect(parseQty('1.234,5')).toBe('1234.5');
    expect(parseQty('3,5')).toBe('3.5');
    expect(parseQty('3.5')).toBe('3.5');
    expect(parseQty('1.10')).toBe('1.10');
    expect(parseQty('1.100')).toBe('1100');
    expect(parseQty(' 100 ')).toBe('100');
    expect(parseQty('')).toBe('');
  });
});

describe('parseBoqPaste', () => {
  it('đọc TSV, bỏ tiêu đề và dòng trống', () => {
    const r = parseBoqPaste('Tên\tĐVT\tKL\tĐơn giá\nCáp Cat6\tm\t3.500\t8.500\n\nỐng\tm\t150,5\t\n');
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ name: 'Cáp Cat6', unitName: 'm', quantity: '3500', unitCost: '8500' });
    expect(r.rows[1]).toMatchObject({ quantity: '150.5', unitCost: '' });
  });
  it('báo lỗi ô số không hợp lệ (#REF!), không biến thành 0', () => {
    const r = parseBoqPaste('Loa\tcái\t#REF!\t100\n\tcái\t1');
    expect(r.errors).toHaveLength(2);
    expect(r.errors[0]).toContain('#REF!');
  });
});

describe('boqRowsToTsv', () => {
  it('xuất TSV có tiêu đề, bỏ tab/xuống dòng trong ô', () => {
    const t = boqRowsToTsv([{ code: 'BOQ-0001', name: 'A\tB', unitName: 'm', quantity: '1.5', unitCost: null, costAmount: null, brand: null, model: null, origin: null, note: 'x\ny' }]);
    expect(t.split('\n')).toHaveLength(2);
    expect(t.split('\n')[1]).toBe('BOQ-0001\tA B\tm\t1.5\t\t\t\t\t\tx y');
  });
});
