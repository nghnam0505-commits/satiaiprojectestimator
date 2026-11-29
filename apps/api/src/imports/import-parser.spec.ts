import { parseImportRows, parseNumber, type RawCell, type RawRow } from './import-parser';

const n = (v: string, f: string | null = null): RawCell => ({ v, t: 'n', f });
const s = (v: string): RawCell => ({ v, t: 's', f: null });
const MAP = {
  A: 'line_no', B: 'description', C: 'origin', D: 'unit', E: 'quantity', F: 'selling_unit_price', G: 'selling_amount',
  H: 'purchase_unit_price', I: 'purchase_amount', K: 'market_unit_price', L: 'ignore',
} as const;

describe('parseNumber', () => {
  it('đọc số Excel và chuỗi định dạng Việt Nam', () => {
    expect(parseNumber(n('1350000.0000000002'))).toEqual({ value: expect.anything() });
    expect(parseNumber(n('4104000.0000000005')).value!.toFixed(4)).toBe('4104000.0000');
    expect(parseNumber(s('1.250.000')).value!.toString()).toBe('1250000');
    expect(parseNumber(s('1,250,000')).value!.toString()).toBe('1250000');
    expect(parseNumber(s('12,5')).value!.toString()).toBe('12.5');
    expect(parseNumber(s('-')).value).toBeNull();
  });
  it('ô lỗi, công thức chưa tính, chữ → lỗi và KHÔNG có giá trị', () => {
    expect(parseNumber({ v: '#REF!', t: 'e', f: '=#REF!*2', err: '#REF!' })).toMatchObject({ value: null, error: expect.stringContaining('#REF!') });
    expect(parseNumber({ v: null, t: 's', f: '=A1*2', noCache: true }).error).toContain('chưa có giá trị');
    expect(parseNumber(s('liên hệ')).error).toContain('không phải số');
  });
});

describe('parseImportRows', () => {
  const rows: RawRow[] = [
    { row: 4, cells: { A: n('5'), B: s('Cấu hình âm thanh'), D: s('Bộ'), E: n('1'), K: n('0', '=H4*1.3') } },
    { row: 5, cells: { A: s('5.1'), B: s('Loa hộp 40W\nModel: BS-540'), C: s('Trung Quốc'), D: s('Cái'), E: n('4'), F: n('1889999.9999999998'), G: n('7559999.999999999'), H: n('1350000', '=1250000*1.08'), I: n('5400000'), K: n('4400000') } },
    { row: 6, cells: { B: s('Công suất: 40W'), F: n('0'), G: n('0'), I: n('0') } },
    { row: 7, cells: { A: s('5.2'), B: s('Bộ điều khiển'), D: s('cái'), E: n('2'), F: n('100'), G: n('300'), H: { v: '#REF!', t: 'e', f: '=#REF!', err: '#REF!' } } },
    { row: 8, cells: { B: s('Bàn nhân viên'), D: s('cái'), H: n('2200000') } },
    { row: 9, cells: { A: s('Tổng cộng (Đã bao gồm VAT):'), G: n('7860000') } },
    { row: 10, cells: { A: s('5.3'), B: s('Loa hộp 40W\nModel: BS-540'), D: s('Cái'), E: n('1'), H: n('-5') } },
    { row: 11, cells: { L: s('chỉ cột bỏ qua') } },
  ];
  const { rows: out, skipped } = parseImportRows(rows, MAP, { mergeContinuationRows: true });
  const byRow = Object.fromEntries(out.map((r) => [r.rowNumber, r]));

  it('nhận diện nhóm theo STT cha và gộp dòng mô tả tiếp nối', () => {
    expect(byRow[4].isGroup).toBe(true);
    expect(byRow[5].parentLineNo).toBe('5');
    expect(byRow[5].mergedRows).toEqual([6]);
    expect(byRow[5].parsed.name).toBe('Loa hộp 40W');
    expect(byRow[5].parsed.specification).toBe('Model: BS-540\nCông suất: 40W');
    expect(byRow[6]).toBeUndefined();
  });
  it('tách giá bán / giá nhập / giá thị trường thành các trường riêng', () => {
    const p = byRow[5].parsed.numbers;
    expect(p.purchase_unit_price).toBe('1350000.0000');
    expect(p.selling_unit_price).toBe('1890000.0000');
    expect(p.market_unit_price).toBe('4400000.0000');
    expect(byRow[5].errors).toEqual([]);
  });
  it('#REF! là lỗi, không thành tiền; thành tiền lệch thì cảnh báo', () => {
    expect(byRow[7].parsed.numbers.purchase_unit_price).toBeNull();
    expect(byRow[7].errors[0]).toMatchObject({ field: 'purchase_unit_price', cell: 'H7' });
    expect(byRow[7].warnings.some((w) => w.message.includes('≠'))).toBe(true);
  });
  it('dòng không STT nhưng có đơn vị là hạng mục riêng; dòng tổng bị bỏ qua', () => {
    expect(byRow[8].isGroup).toBe(false);
    expect(byRow[8].warnings.some((w) => w.field === 'quantity')).toBe(true);
    expect(skipped).toEqual([{ row: 9, reason: expect.any(String) }]);
    expect(byRow[11]).toBeUndefined();
  });
  it('giá âm là lỗi; trùng tên trong file thì cảnh báo', () => {
    expect(byRow[10].errors.some((e) => e.message.includes('âm'))).toBe(true);
    expect(byRow[10].warnings.some((w) => w.message.includes('dòng 5'))).toBe(true);
  });
  it('không gộp khi người dùng tắt tùy chọn', () => {
    const r = parseImportRows(rows, MAP, { mergeContinuationRows: false });
    expect(r.rows.find((x) => x.rowNumber === 6)?.errors.some((e) => e.field === 'unit')).toBe(true);
  });
});
