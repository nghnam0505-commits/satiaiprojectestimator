import { describe, expect, it } from 'vitest';
import { companySettingsSchema, exportRequestSchema, quotationCancelSchema, quotationUpdateSchema } from './quotation';

const base = {
  expectedVersion: 1, title: 'Báo giá', recipientName: '', recipientAddress: null, attentionTo: undefined, quoteDate: '2026-12-07',
  validityDays: '', paymentTerms: '', deliveryTerms: null, warrantyTerms: null, otherTerms: null, note: null,
};

describe('companySettingsSchema', () => {
  it('bắt buộc tên; trường trống → null (không tự điền)', () => {
    expect(companySettingsSchema.safeParse({ name: '' }).success).toBe(false);
    const r = companySettingsSchema.parse({ name: 'Công ty A', address: '', email: '' });
    expect(r).toMatchObject({ name: 'Công ty A', address: null, email: null, taxCode: null });
  });
  it('mã số thuế 10–14 chữ số, email hợp lệ', () => {
    expect(companySettingsSchema.safeParse({ name: 'Công ty A', taxCode: '0101234567' }).success).toBe(true);
    expect(companySettingsSchema.safeParse({ name: 'Công ty A', taxCode: '0101234567-001' }).success).toBe(true);
    expect(companySettingsSchema.safeParse({ name: 'Công ty A', taxCode: '123' }).success).toBe(false);
    expect(companySettingsSchema.safeParse({ name: 'Công ty A', email: 'abc' }).success).toBe(false);
  });
});

describe('quotationUpdateSchema', () => {
  it('chuẩn hóa trường trống, hiệu lực trống → null', () => {
    const r = quotationUpdateSchema.parse(base);
    expect(r).toMatchObject({ recipientName: null, attentionTo: null, validityDays: null, paymentTerms: null });
  });
  it('ngày báo giá phải là ngày có thật', () => {
    expect(quotationUpdateSchema.safeParse({ ...base, quoteDate: '2026-13-01' }).success).toBe(false);
    expect(quotationUpdateSchema.safeParse({ ...base, quoteDate: '2026-02-30' }).success).toBe(false);
    expect(quotationUpdateSchema.safeParse({ ...base, quoteDate: '07/12/2026' }).success).toBe(false);
    expect(quotationUpdateSchema.safeParse({ ...base, quoteDate: '2028-02-29' }).success).toBe(true);
  });
  it('hiệu lực 1–365 ngày; tiêu đề bắt buộc', () => {
    expect(quotationUpdateSchema.safeParse({ ...base, validityDays: 0 }).success).toBe(false);
    expect(quotationUpdateSchema.safeParse({ ...base, validityDays: '400' }).success).toBe(false);
    expect(quotationUpdateSchema.parse({ ...base, validityDays: '30' }).validityDays).toBe(30);
    expect(quotationUpdateSchema.safeParse({ ...base, title: ' ' }).success).toBe(false);
  });
});

describe('hủy và xuất', () => {
  it('hủy phải có lý do', () => {
    expect(quotationCancelSchema.safeParse({ reason: 'x' }).success).toBe(false);
    expect(quotationCancelSchema.safeParse({ reason: 'Khách dừng dự án' }).success).toBe(true);
  });
  it('chỉ nhận XLSX/DOCX/PDF', () => {
    expect(exportRequestSchema.safeParse({ format: 'PDF' }).success).toBe(true);
    expect(exportRequestSchema.safeParse({ format: 'CSV' }).success).toBe(false);
    expect(exportRequestSchema.safeParse({ format: 'XLSX', revisionNo: 0 }).success).toBe(false);
  });
});
