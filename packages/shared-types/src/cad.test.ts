import { describe, expect, it } from 'vitest';
import { cadLineReference, cadToBoqSchema, textLooksElectrical } from './index';

const cat = '11111111-1111-4111-8111-111111111111';

describe('cadToBoqSchema', () => {
  it('đếm block bắt buộc chọn block', () => {
    expect(cadToBoqSchema.safeParse({ lines: [{ kind: 'BLOCK_COUNT', layer: 'E', categoryId: cat, name: 'Ổ cắm' }] }).success).toBe(false);
    expect(cadToBoqSchema.safeParse({ lines: [{ kind: 'BLOCK_COUNT', layer: 'E', block: 'O_CAM', categoryId: cat, name: 'Ổ cắm' }] }).success).toBe(true);
  });

  it('không nhận khối lượng từ trình duyệt (trường lạ bị bỏ)', () => {
    const r = cadToBoqSchema.parse({ lines: [{ kind: 'LAYER_LENGTH', layer: 'T', categoryId: cat, name: 'Ống', quantity: '999' }] });
    expect('quantity' in r.lines[0]).toBe(false);
    expect(r.lines[0].itemType).toBe('MATERIAL');
    expect(r.unitConfirmed).toBe(false);
  });

  it('cần ít nhất một dòng; hệ số đơn vị phải là số dương dạng thập phân', () => {
    expect(cadToBoqSchema.safeParse({ lines: [] }).success).toBe(false);
    const line = { kind: 'CLOSED_AREA', layer: 'P', categoryId: cat, name: 'Sàn' };
    expect(cadToBoqSchema.safeParse({ lines: [line], unitToMeter: '-1' }).success).toBe(false);
    expect(cadToBoqSchema.safeParse({ lines: [line], unitToMeter: '0.001', unitConfirmed: true }).success).toBe(true);
  });
});

describe('cadLineReference / textLooksElectrical', () => {
  it('ghi tham chiếu dễ đọc', () => {
    expect(cadLineReference('BLOCK_COUNT', 'E_DIEN', 'O_CAM')).toBe('Block "O_CAM" · layer E_DIEN');
    expect(cadLineReference('LAYER_LENGTH', 'TUONG')).toBe('Chiều dài · layer TUONG');
  });
  it('nhận biết nội dung điện', () => {
    expect(textLooksElectrical('Cáp điện CXV 4x16')).toBe(true);
    expect(textLooksElectrical('Ống luồn dây mạng')).toBe(false);
  });
});
