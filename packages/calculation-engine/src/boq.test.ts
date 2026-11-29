import { describe, expect, it } from 'vitest';
import { boqLineCost, evaluateQuantity, summarizeBoq } from './boq';

describe('evaluateQuantity', () => {
  it('ví dụ Master Prompt: 100 điểm × 35 m/điểm × 1.10 = 3.850 m (hệ số đã xác nhận)', () => {
    const r = evaluateQuantity({ type: 'POINTS_X_NORM', params: { points: '100', normPerPoint: '35' }, factor: '1.10', factorConfirmed: true });
    expect(r.quantity).toBe('3850');
    expect(r.expression).toBe('100 × 35 × 1.1 = 3850');
  });
  it('hệ số ≠ 1 chưa xác nhận → lỗi, không tự áp dụng', () => {
    expect(() => evaluateQuantity({ type: 'POINTS_X_NORM', params: { points: '100', normPerPoint: '35' }, factor: '1.1' })).toThrow(/xác nhận/);
  });
  it('hệ số = 1 hoặc trống không cần xác nhận', () => {
    expect(evaluateQuantity({ type: 'L_W', params: { length: '12.5', width: '8' }, factor: '1' }).quantity).toBe('100');
    expect(evaluateQuantity({ type: 'L_W', params: { length: '12.5', width: '8' } }).expression).toBe('12.5 × 8 = 100');
    expect(evaluateQuantity({ type: 'MANUAL', params: { quantity: '2' } }).expression).toBe('2');
    expect(evaluateQuantity({ type: 'DRAWING', params: { quantity: '420' }, factor: '1.05', factorConfirmed: true }).expression).toBe('420 × 1.05 = 441');
  });
  it('D × R × C, SL × vị trí, thủ công, theo bản vẽ', () => {
    expect(evaluateQuantity({ type: 'L_W_H', params: { length: '2', width: '3', height: '0.15' } }).quantity).toBe('0.9');
    expect(evaluateQuantity({ type: 'QTY_X_POSITIONS', params: { quantityPerPosition: '2', positions: '24' } }).quantity).toBe('48');
    expect(evaluateQuantity({ type: 'MANUAL', params: { quantity: '7' } }).quantity).toBe('7');
    expect(evaluateQuantity({ type: 'DRAWING', params: { quantity: '35.25' } }).quantity).toBe('35.25');
  });
  it('làm tròn khối lượng 4 chữ số, không sai số nhị phân', () => {
    expect(evaluateQuantity({ type: 'L_W', params: { length: '0.1', width: '0.2' } }).quantity).toBe('0.02');
    expect(evaluateQuantity({ type: 'L_W', params: { length: '1.23456', width: '1' } }).quantity).toBe('1.2346');
  });
  it('thiếu thông số / số âm / hệ số ≤ 0 → lỗi tiếng Việt', () => {
    expect(() => evaluateQuantity({ type: 'L_W', params: { length: '2' } })).toThrow('Thiếu thông số "Rộng"');
    expect(() => evaluateQuantity({ type: 'L_W', params: { length: '-2', width: '1' } })).toThrow(/không được âm/);
    expect(() => evaluateQuantity({ type: 'L_W', params: { length: '2', width: '1' }, factor: '0', factorConfirmed: true })).toThrow(/lớn hơn 0/);
  });
});

describe('boqLineCost & summarizeBoq', () => {
  it('thành tiền = SL × giá vốn, làm tròn đồng; thiếu dữ liệu → null', () => {
    expect(boqLineCost('3850', '15000')).toBe('57750000');
    expect(boqLineCost('3', '333.3333')).toBe('1000');
    expect(boqLineCost(null, '1')).toBeNull();
    expect(boqLineCost('1', null)).toBeNull();
  });
  it('tổng theo nhóm, bộ môn, toàn BOQ; đếm dòng chưa đủ dữ liệu', () => {
    const s = summarizeBoq([
      { disciplineId: 'NET', categoryId: 'cap', quantity: '3850', unitCost: '15000' },
      { disciplineId: 'NET', categoryId: 'sw', quantity: '2', unitCost: '5000000' },
      { disciplineId: 'NET', categoryId: 'sw', quantity: '1', unitCost: null },
      { disciplineId: 'ELEC', categoryId: 'den', quantity: '10', unitCost: '250000' },
    ]);
    expect(s.total).toEqual({ total: '70250000', lines: 4, incompleteLines: 1 });
    expect(s.byDiscipline.NET.total).toBe('67750000');
    expect(s.byCategory.sw).toEqual({ total: '10000000', lines: 2, incompleteLines: 1 });
    expect(s.byDiscipline.ELEC.total).toBe('2500000');
  });
});
