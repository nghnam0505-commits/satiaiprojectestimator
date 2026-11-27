import { decodeOriginalName, safeFileName } from './storage.service';

describe('safeFileName', () => {
  it('giữ tiếng Việt, loại ký tự nguy hiểm', () => {
    expect(safeFileName('Báo giá ../../etc/passwd')).toBe('Báo giá .._.._etc_passwd');
    expect(safeFileName('a:b*c?.pdf')).toBe('a_b_c_.pdf');
    expect(safeFileName('...')).toBe('file');
  });
});

describe('decodeOriginalName', () => {
  it('khôi phục UTF-8 từ latin1', () => {
    const latin1 = Buffer.from('Bản vẽ tầng 1.pdf', 'utf8').toString('latin1');
    expect(decodeOriginalName(latin1)).toBe('Bản vẽ tầng 1.pdf');
  });
});
