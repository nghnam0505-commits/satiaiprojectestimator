import { describe, expect, it } from 'vitest';
import { estimateSettingsSchema, projectCostSchema, taxRateSchema } from './estimate';

describe('taxRateSchema', () => {
  it('chuẩn hóa thuế suất theo loại', () => {
    expect(taxRateSchema.parse({ code: 'VAT8', name: 'VAT 8%', kind: 'STANDARD', rate: '0.08' }).rate).toBe('0.08');
    expect(taxRateSchema.parse({ code: 'VAT0', name: '0%', kind: 'ZERO', rate: '' }).rate).toBe('0');
    expect(taxRateSchema.parse({ code: 'KCT', name: 'Không chịu thuế', kind: 'EXEMPT', rate: '0.1' }).rate).toBeNull();
    expect(taxRateSchema.safeParse({ code: 'X', name: 'X', kind: 'STANDARD', rate: '' }).success).toBe(false);
    expect(taxRateSchema.safeParse({ code: 'X', name: 'X', kind: 'STANDARD', rate: '8' }).success).toBe(false);
  });
});

describe('estimateSettingsSchema', () => {
  const base = { expectedVersion: 1, contingencyMode: 'NONE' };
  it('margin trống = chưa nhập; margin ≥ 100% bị từ chối', () => {
    expect(estimateSettingsSchema.parse({ ...base, targetMargin: '' }).targetMargin).toBeNull();
    expect(estimateSettingsSchema.safeParse({ ...base, targetMargin: '1' }).success).toBe(false);
    expect(estimateSettingsSchema.parse({ ...base, targetMargin: '0.2' }).targetMargin).toBe('0.2');
  });
  it('dự phòng phải có cơ sở và ghi chú lý do', () => {
    expect(estimateSettingsSchema.safeParse({ ...base, contingencyMode: 'RATE', contingencyRate: '0.05' }).success).toBe(false);
    expect(estimateSettingsSchema.safeParse({ ...base, contingencyMode: 'RATE', contingencyRate: '0.05', contingencyBase: 'DIRECT' }).success).toBe(false);
    expect(estimateSettingsSchema.safeParse({ ...base, contingencyMode: 'RATE', contingencyRate: '0.05', contingencyBase: 'DIRECT', contingencyNote: 'Rủi ro giá' }).success).toBe(true);
  });
});

describe('projectCostSchema', () => {
  it('nhóm chi phí phải khớp loại trực tiếp/gián tiếp', () => {
    expect(projectCostSchema.safeParse({ kind: 'DIRECT', category: 'SURVEY', name: 'x', mode: 'AMOUNT', amount: '1' }).success).toBe(false);
    expect(projectCostSchema.safeParse({ kind: 'INDIRECT', category: 'SURVEY', name: 'x', mode: 'AMOUNT', amount: '1000' }).success).toBe(true);
    expect(projectCostSchema.safeParse({ kind: 'INDIRECT', category: 'SURVEY', name: 'x', mode: 'RATE', rate: '0.05' }).success).toBe(false);
    expect(projectCostSchema.safeParse({ kind: 'DIRECT', category: 'MACHINERY', name: 'x', mode: 'RATE', rate: '0.05', base: 'DIRECT_TOTAL' }).success).toBe(false);
  });
});
