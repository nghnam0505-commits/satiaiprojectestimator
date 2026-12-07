import { describe, expect, it } from 'vitest';
import { vndInWords } from './words';

describe('vndInWords – đọc số tiền bằng chữ', () => {
  it.each([
    ['0', 'Không đồng'],
    ['5', 'Năm đồng'],
    ['15', 'Mười lăm đồng'],
    ['21', 'Hai mươi mốt đồng'],
    ['105', 'Một trăm linh năm đồng'],
    ['1005', 'Một nghìn không trăm linh năm đồng'],
    ['10000', 'Mười nghìn đồng'],
    ['250000', 'Hai trăm năm mươi nghìn đồng'],
    ['825000000', 'Tám trăm hai mươi lăm triệu đồng'],
    ['893750000', 'Tám trăm chín mươi ba triệu bảy trăm năm mươi nghìn đồng'],
    ['1000000000', 'Một tỷ đồng'],
    ['1000050000', 'Một tỷ không trăm năm mươi nghìn đồng'],
    ['2511478490', 'Hai tỷ năm trăm mười một triệu bốn trăm bảy mươi tám nghìn bốn trăm chín mươi đồng'],
    ['1000000000000', 'Một nghìn tỷ đồng'],
  ])('%s → %s', (n, w) => expect(vndInWords(n)).toBe(w));
  it('từ chối giá trị không phải số nguyên', () => {
    expect(() => vndInWords('12.5')).toThrow();
    expect(() => vndInWords('#REF!')).toThrow();
  });
});
