import { describe, expect, it } from 'vitest';
import { boqItemSchema, boqPasteSchema } from './boq';

const base = { categoryId: '7f2c2f4e-7c2b-4b55-9a51-6b2f0e8f1a11', itemType: 'MATERIAL', name: 'Cáp Cat6', formulaType: 'MANUAL', costSource: 'NONE' };

describe('boqItemSchema', () => {
  it('giá vốn nhập tay phải có số tiền và nguồn', () => {
    expect(boqItemSchema.safeParse({ ...base, costSource: 'MANUAL', unitCost: '15000' }).success).toBe(false);
    expect(boqItemSchema.safeParse({ ...base, costSource: 'MANUAL', unitCost: '15000', costNote: 'Báo giá NCC A' }).success).toBe(true);
  });
  it('lấy giá thư viện phải chọn vật tư', () => {
    expect(boqItemSchema.safeParse({ ...base, costSource: 'LIBRARY_QUOTE' }).success).toBe(false);
  });
  it('thông số số được chuẩn hóa thành chuỗi', () => {
    const r = boqItemSchema.parse({ ...base, formulaType: 'L_W', formulaParams: { length: 12.5, width: '8' } });
    expect(r.formulaParams).toEqual({ length: '12.5', width: '8' });
  });
});

describe('boqPasteSchema', () => {
  it('giới hạn 500 dòng và bắt buộc tên', () => {
    expect(boqPasteSchema.safeParse({ categoryId: base.categoryId, rows: [{ name: '' }] }).success).toBe(false);
    expect(boqPasteSchema.safeParse({ categoryId: base.categoryId, rows: [{ name: 'A', quantity: '2' }] }).success).toBe(true);
  });
});
