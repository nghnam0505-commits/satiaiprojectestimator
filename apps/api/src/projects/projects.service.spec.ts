import { buildProjectWhere, toProjectData } from './projects.service';

describe('toProjectData', () => {
  it('chuyển tiền sang Decimal, giữ chính xác', () => {
    const d = toProjectData({ name: 'A', budgetVnd: '1234567890123.4567' });
    expect(d.budgetVnd?.toString()).toBe('1234567890123.4567');
    expect(d.customerId).toBeNull();
    expect(d.location).toBeNull();
  });
  it('ngày lưu dạng UTC 00:00', () => {
    const d = toProjectData({ name: 'A', startDate: '2026-12-01' });
    expect(d.startDate?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('buildProjectWhere', () => {
  it('mặc định ẩn dự án lưu trữ và đã xóa', () => {
    expect(buildProjectWhere({})).toEqual({ deletedAt: null, status: { not: 'ARCHIVED' } });
  });
  it('lọc theo trạng thái cụ thể', () => {
    expect(buildProjectWhere({ status: 'ARCHIVED' }).status).toBe('ARCHIVED');
  });
  it('tìm kiếm theo nhiều trường', () => {
    const w = buildProjectWhere({ search: 'văn phòng' });
    expect(JSON.stringify(w.AND)).toContain('văn phòng');
  });
});
