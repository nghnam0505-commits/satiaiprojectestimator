import { describe, expect, it } from 'vitest';
import { canTransition, projectSchema, isAllowedDocument, PROJECT_STATUSES, PROJECT_STATUS_LABELS, PROJECT_STATUS_TRANSITIONS } from './index';

describe('project status', () => {
  it('mọi trạng thái có nhãn tiếng Việt và ma trận chuyển', () => {
    for (const s of PROJECT_STATUSES) {
      expect(PROJECT_STATUS_LABELS[s]).toBeTruthy();
      expect(Array.isArray(PROJECT_STATUS_TRANSITIONS[s])).toBe(true);
    }
  });
  it('chặn chuyển trạng thái nhảy cóc', () => {
    expect(canTransition('DRAFT', 'INFORMATION_COMPLETED')).toBe(true);
    expect(canTransition('DRAFT', 'SUBMITTED')).toBe(false);
    expect(canTransition('LOST', 'AWARDED')).toBe(false);
    expect(canTransition('SUBMITTED', 'AWARDED')).toBe(true);
  });
  it('mọi trạng thái (trừ ARCHIVED) đều lưu trữ được', () => {
    for (const s of PROJECT_STATUSES) if (s !== 'ARCHIVED') expect(canTransition(s, 'ARCHIVED')).toBe(true);
  });
});

describe('projectSchema', () => {
  it('chấp nhận dữ liệu tối thiểu', () => {
    expect(projectSchema.parse({ name: 'Cải tạo văn phòng' }).name).toBe('Cải tạo văn phòng');
  });
  it('chuẩn hóa chuỗi rỗng thành undefined và giữ tiền dạng chuỗi', () => {
    const r = projectSchema.parse({ name: 'A', budgetVnd: '1500000000', location: '  ', floors: '3' });
    expect(r.budgetVnd).toBe('1500000000');
    expect(r.location).toBeUndefined();
    expect(r.floors).toBe(3);
  });
  it('từ chối ngân sách âm hoặc không phải số', () => {
    expect(projectSchema.safeParse({ name: 'A', budgetVnd: '-1' }).success).toBe(false);
    expect(projectSchema.safeParse({ name: 'A', budgetVnd: '1e9' }).success).toBe(false);
  });
  it('từ chối ngày kết thúc trước ngày bắt đầu', () => {
    const r = projectSchema.safeParse({ name: 'A', startDate: '2026-12-10', expectedEndDate: '2026-12-01' });
    expect(r.success).toBe(false);
  });
  it('bắt buộc tên dự án', () => {
    expect(projectSchema.safeParse({ name: '  ' }).success).toBe(false);
  });
});

describe('documents', () => {
  it('kiểm tra phần mở rộng', () => {
    expect(isAllowedDocument('BanVe.DWG')).toBe(true);
    expect(isAllowedDocument('bao-gia.xlsx')).toBe(true);
    expect(isAllowedDocument('virus.exe')).toBe(false);
    expect(isAllowedDocument('noext')).toBe(false);
  });
});
