import { formatCustomerCode, formatProjectCode } from './code-sequence';

describe('sinh mã', () => {
  it('mã dự án DA-YYYY-NNNN', () => {
    expect(formatProjectCode(2026, 1)).toBe('DA-2026-0001');
    expect(formatProjectCode(2026, 12345)).toBe('DA-2026-12345');
  });
  it('mã khách hàng KH-NNNN', () => {
    expect(formatCustomerCode(7)).toBe('KH-0007');
  });
});
