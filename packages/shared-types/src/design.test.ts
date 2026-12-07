import { describe, expect, it } from 'vitest';
import {
  designContentSchema, designDecisionSchema, designHasElectrical, designToBoqSchema, ELECTRICAL_CHECK_TEXT, normalizeDesignDraft, withElectricalCheck,
} from './design';
import { laborRateSchema } from './estimate';

const empty = designContentSchema.parse({});
const net = { code: 'NETWORK_IT', name: 'Hạ tầng mạng và CNTT' };
const elec = { code: 'ELECTRICAL', name: 'Hệ thống điện' };

describe('normalizeDesignDraft', () => {
  it('khoan dung: bỏ phần tử sai, chuỗi → điểm Chưa xác minh, khối lượng không cơ sở bị bỏ, không giữ trường giá', () => {
    const n = normalizeDesignDraft({
      summary: ' Tóm tắt ',
      solution: ['Dùng cáp Cat6', { text: '' }, { text: 'Tủ rack', origin: 'BLAH' }],
      items: [
        { name: 'Cáp', quantity: 3000, quantityBasis: null, unitPrice: 12000, origin: 'INFERRED' },
        { name: 'Tủ', quantity: '2', quantityBasis: 'Người dùng nêu', cost: 9 },
        { name: '' },
      ],
      schedule: [{ phase: 'Kéo cáp', durationDays: 5 }, { phase: 'X', durationDays: -1 }, { durationDays: 1 }],
    })!;
    expect(n.content.summary).toBe('Tóm tắt');
    expect(n.content.solution).toEqual([
      { text: 'Dùng cáp Cat6', origin: 'UNVERIFIED', source: null },
      { text: 'Tủ rack', origin: 'UNVERIFIED', source: null },
    ]);
    expect(n.content.items.map((i) => [i.name, i.quantity])).toEqual([['Cáp', null], ['Tủ', '2']]);
    expect(JSON.stringify(n.content)).not.toMatch(/unitPrice|cost|12000/);
    expect(n.content.schedule.map((s) => s.durationDays)).toEqual([5, null]);
    expect(n.quantityDropped).toBe(1);
    expect(n.rejected).toBe(3);
  });
  it('trả null khi không phải object hoặc rỗng', () => {
    expect(normalizeDesignDraft('abc')).toBeNull();
    expect(normalizeDesignDraft([])).toBeNull();
    expect(normalizeDesignDraft({ foo: 1 })).toBeNull();
  });
});

describe('Nội dung điện luôn gắn cờ kỹ sư kiểm tra', () => {
  it('bộ môn điện → thêm dòng kiểm tra một lần', () => {
    const c = withElectricalCheck(empty, elec);
    expect(c.engineeringChecks[0]).toMatchObject({ text: ELECTRICAL_CHECK_TEXT, origin: 'INFERRED' });
    expect(withElectricalCheck(c, elec).engineeringChecks).toHaveLength(1);
  });
  it('bộ môn khác nhưng có nội dung điện (CB, sụt áp, kW) → cũng gắn cờ', () => {
    expect(designHasElectrical({ ...empty, solution: [{ text: 'Lắp CB 32A cho tủ rack', origin: 'INFERRED', source: null }] }, net)).toBe(true);
    expect(designHasElectrical({ ...empty, items: [{ name: 'UPS 3 kW', spec: null, itemType: 'EQUIPMENT', unit: 'bộ', quantity: null, quantityBasis: null, origin: 'INFERRED', source: null }] }, net)).toBe(true);
    expect(designHasElectrical({ ...empty, summary: 'Mạng LAN Cat6' }, net)).toBe(false);
  });
});

describe('Schema duyệt / chuyển BOQ', () => {
  it('không duyệt phải có lý do; người duyệt bắt buộc', () => {
    expect(designDecisionSchema.safeParse({ expectedVersion: 1, decision: 'REJECT', approverName: 'Nguyễn A' }).success).toBe(false);
    expect(designDecisionSchema.safeParse({ expectedVersion: 1, decision: 'APPROVE', approverName: '' }).success).toBe(false);
    expect(designDecisionSchema.safeParse({ expectedVersion: 1, decision: 'APPROVE', approverName: 'Nguyễn A' }).success).toBe(true);
  });
  it('khối lượng chuyển BOQ phải có cơ sở', () => {
    const base = { expectedVersion: 1, categoryId: '00000000-0000-4000-8000-000000000000' };
    expect(designToBoqSchema.safeParse({ ...base, items: [{ index: 0, quantity: '5' }] }).success).toBe(false);
    expect(designToBoqSchema.safeParse({ ...base, items: [{ index: 0, quantity: '5', quantityBasis: 'Đếm bản vẽ' }] }).success).toBe(true);
    expect(designToBoqSchema.safeParse({ ...base, items: [{ index: 0, quantity: '' }] }).success).toBe(true);
    expect(designToBoqSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });
});

describe('laborRateSchema', () => {
  const ok = { code: 'NC-01', name: 'Thợ điện bậc 3.5/7', unit: 'công', rate: '450000', referenceSource: 'Báo giá đội thi công 12/2026' };
  it('bắt buộc nguồn tham chiếu, đơn giá ≥ 0', () => {
    expect(laborRateSchema.safeParse(ok).success).toBe(true);
    expect(laborRateSchema.safeParse({ ...ok, referenceSource: '' }).success).toBe(false);
    expect(laborRateSchema.safeParse({ ...ok, rate: '-1' }).success).toBe(false);
  });
  it('ngày hiệu lực phải là ngày thật', () => {
    expect(laborRateSchema.safeParse({ ...ok, effectiveFrom: '2026-02-30' }).success).toBe(false);
    expect(laborRateSchema.safeParse({ ...ok, effectiveFrom: '2026-12-01' }).success).toBe(true);
  });
});
