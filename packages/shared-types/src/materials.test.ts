import { describe, expect, it } from 'vitest';
import { importCreateSchema, materialSchema, normalizeVi, parentLineNo, supplierQuoteSchema, unitCode } from './index';

describe('chuẩn hóa tiếng Việt', () => {
  it('bỏ dấu, đ, khoảng trắng', () => {
    expect(normalizeVi('  Bộ  điều khiển  TRUNG TÂM ')).toBe('bo dieu khien trung tam');
    expect(unitCode('Hệ thống')).toBe('he_thong');
    expect(unitCode('Cái')).toBe(unitCode('cái'));
  });
  it('STT cha', () => {
    expect(parentLineNo('5.1')).toBe('5');
    expect(parentLineNo('5.10.2')).toBe('5.10');
    expect(parentLineNo('5')).toBeNull();
  });
});

describe('schema vật tư & báo giá', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  it('vật tư cần tên và đơn vị', () => {
    expect(materialSchema.safeParse({ name: 'Cáp Cat6' }).success).toBe(false);
    expect(materialSchema.safeParse({ name: 'Cáp Cat6', unitId: uuid }).success).toBe(true);
    expect(materialSchema.safeParse({ name: 'X', unitId: uuid, code: 'mã có dấu' }).success).toBe(false);
  });
  it('báo giá: VAT là tỷ lệ 0..1, không cho 8 hay 10', () => {
    const base = { materialId: uuid, quoteDate: '2026-11-29', purchasePrice: '1250000', priceIncludesVat: false, costBasis: 'EX_VAT' };
    expect(supplierQuoteSchema.safeParse({ ...base, vatRate: '0.08' }).success).toBe(true);
    expect(supplierQuoteSchema.safeParse({ ...base, vatRate: '8' }).success).toBe(false);
    expect(supplierQuoteSchema.safeParse({ ...base, validUntil: '2026-11-01' }).success).toBe(false);
  });
  it('mapping cột chỉ nhận chữ cái cột hợp lệ', () => {
    const base = { projectId: uuid, documentId: uuid, versionNo: 1, sheetName: 'S', headerRow: 3, dataStartRow: 4 };
    expect(importCreateSchema.safeParse({ ...base, columnMapping: { B: 'description' } }).success).toBe(true);
    expect(importCreateSchema.safeParse({ ...base, columnMapping: { b1: 'description' } }).success).toBe(false);
    expect(importCreateSchema.safeParse({ ...base, columnMapping: { B: 'gia_von' } }).success).toBe(false);
  });
});
