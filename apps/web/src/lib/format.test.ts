import { describe, expect, it } from 'vitest';
import { formatBytes, formatDate, formatNumber, formatVnd, parseVndInput, percentToRate, rateToPercent } from './format';

describe('format', () => {
  it('định dạng VNĐ không qua floating-point', () => {
    expect(formatVnd('2900000000')).toBe('2.900.000.000 ₫');
    expect(formatVnd('123456789012345678')).toBe('123.456.789.012.345.678 ₫');
    expect(formatVnd('3000000000.5000')).toBe('3.000.000.000,5 ₫');
    expect(formatVnd(null)).toBe('—');
  });
  it('định dạng số', () => {
    expect(formatNumber('350.5000')).toBe('350,5');
    expect(formatNumber(1200)).toBe('1.200');
  });
  it('ngày lưu UTC hiển thị đúng ngày', () => {
    expect(formatDate('2026-12-01T00:00:00.000Z')).toBe('1/12/2026');
  });
  it('parse tiền nhập kiểu Việt Nam', () => {
    expect(parseVndInput('1.500.000')).toBe('1500000');
    expect(parseVndInput('1.500.000,25 ₫')).toBe('1500000.25');
    expect(parseVndInput('')).toBe('');
  });
  it('dung lượng', () => {
    expect(formatBytes('2048')).toBe('2.0 KB');
  });
});

describe('percentToRate / rateToPercent', () => {
  it('chuyển phần trăm ↔ tỷ lệ bằng chuỗi, không sai số', () => {
    expect(percentToRate('8')).toBe('0.08');
    expect(percentToRate('8,5')).toBe('0.085');
    expect(percentToRate('10%')).toBe('0.1');
    expect(percentToRate('100')).toBe('1');
    expect(percentToRate('abc')).toBe('');
    expect(rateToPercent('0.08')).toBe('8');
    expect(rateToPercent('0.085')).toBe('8,5');
    expect(rateToPercent('1')).toBe('100');
    expect(rateToPercent('0.1')).toBe('10');
  });
});
