import { autoMapLibraryColumns } from '@sati/shared-types';
import { parseDateText, parseNumberText, type CellVal } from './library-import-parser';

const t = (text: string): CellVal => ({ text, number: null, date: null });

describe('nhập thư viện từ Excel – đọc ô', () => {
  it('số kiểu Việt Nam và quốc tế; không đoán chuỗi lạ', () => {
    expect(parseNumberText(t('1.250.000')).value).toBe('1250000');
    expect(parseNumberText(t('1,250,000')).value).toBe('1250000');
    expect(parseNumberText(t('1.250.000,5')).value).toBe('1250000.5');
    expect(parseNumberText(t('1,250,000.5')).value).toBe('1250000.5');
    expect(parseNumberText(t('0,02')).value).toBe('0.02');
    expect(parseNumberText(t('8000 đ')).value).toBe('8000');
    expect(parseNumberText({ text: '35', number: 35, date: null }).value).toBe('35');
    expect(parseNumberText(t('12abc')).error).toMatch(/không phải số/);
    expect(parseNumberText({ text: null, number: null, date: null, error: 'Ô lỗi #REF!' }).error).toBe('Ô lỗi #REF!');
  });
  it('ngày dd/mm/yyyy, yyyy-mm-dd, ô ngày Excel; ngày không có thật bị từ chối', () => {
    expect(parseDateText(t('15/01/2026')).value).toBe('2026-01-15');
    expect(parseDateText(t('2026-1-5')).value).toBe('2026-01-05');
    expect(parseDateText({ text: null, number: null, date: new Date(Date.UTC(2026, 1, 1)) }).value).toBe('2026-02-01');
    expect(parseDateText(t('31/02/2026')).error).toMatch(/không có thật/);
    expect(parseDateText(t('tháng 1')).error).toMatch(/không hợp lệ/);
  });
  it('tự nhận cột theo tiêu đề (không dấu, có dấu *), mỗi cột một trường', () => {
    expect(autoMapLibraryColumns('MATERIAL', { A: 'STT', B: 'Tên vật tư *', C: 'ĐVT', D: 'Hãng SX', E: 'Mã VT' })).toEqual({ code: 'E', name: 'B', unit: 'C', brand: 'D' });
    expect(autoMapLibraryColumns('LABOR_RATE', { A: 'Mã đơn giá', B: 'Đơn giá (VND) *', C: 'Nguồn' })).toEqual({ code: 'A', rate: 'B', referenceSource: 'C' });
  });
});
