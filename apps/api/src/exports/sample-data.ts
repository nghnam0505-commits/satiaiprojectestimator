/**
 * Dữ liệu MẪU dùng cho unit test và để dựng file mẫu chuẩn (scripts/render-samples.ts).
 * Ví dụ Phần 17.4/17.5 của đặc tả – KHÔNG phải số liệu thật của dự án nào.
 */
import type { BoqSource, EstimateSnapshot, QuotationSnapshot } from './builders';
import type { CompanyHeader } from './doc-model';

export const sampleCompany: CompanyHeader = { name: 'Công ty Kiểm Thử ABC', address: 'Số 1 Đường Thử, Quận Một', taxCode: '0101234567', phone: '028 0000 0000', email: 'kt@example.com', representative: 'Nguyễn Văn Thử', representativeTitle: 'Giám đốc' };

/** Ví dụ Phần 17.4/17.5: vật tư 500 tr, nhân công 100 tr, chi phí khác 60 tr, margin 20% */
export const sampleQuotation: QuotationSnapshot = {
  code: 'BG-2026-0001', title: 'Báo giá cải tạo văn phòng – hạng mục điện, mạng', status: 'ISSUED', revisionNo: 1, quoteDate: '2026-12-07', validityDays: 30,
  project: { code: 'DA-2026-0001', name: 'Cải tạo văn phòng tầng 5' },
  recipientName: 'Công ty Khách Hàng Đông Á', recipientAddress: 'Hà Nội', attentionTo: 'Ông Trần Văn Khách',
  terms: { paymentTerms: 'Tạm ứng 30%, thanh toán 70% khi nghiệm thu', deliveryTerms: '30 ngày', warrantyTerms: '12 tháng', otherTerms: null },
  note: null,
  items: [
    { disciplineName: 'Điện', categoryName: 'Dây dẫn', code: 'BOQ-0001', name: 'Cáp điện Cu/PVC 2×2,5mm²', description: 'Ruột đồng, cách điện PVC', brand: 'Cadivi', model: 'VCm', origin: 'Việt Nam', unitName: 'm', quantity: '1000', unitPrice: '687500', amount: '687500000', taxCode: 'VAT8' },
    { disciplineName: 'Mạng và CNTT', categoryName: 'Nhân công', code: 'BOQ-0002', name: 'Nhân công kéo cáp, đấu nối', description: null, brand: null, model: null, origin: null, unitName: 'gói', quantity: '1', unitPrice: '137500000', amount: '137500000', taxCode: 'VAT10' },
  ],
  totals: { subtotal: '825000000', discount: '0', afterDiscount: '825000000', vatTotal: '68750000', totalPayment: '893750000', vatByRate: [{ key: 'VAT8', rate: '0.08', vat: '55000000' }, { key: 'VAT10', rate: '0.1', vat: '13750000' }] },
};

export const sampleEstimate: EstimateSnapshot = {
  project: { code: 'DA-2026-0001', name: 'Cải tạo văn phòng tầng 5', budgetVnd: '850000000', customer: { name: 'Công ty Khách Hàng Đông Á' } },
  settings: { targetMargin: '0.2', discountRate: null, discountAmount: null, contingencyMode: 'NONE', contingencyRate: null, contingencyAmount: null, contingencyBase: null, contingencyNote: null, note: null },
  disciplines: [{ id: 'd1', name: 'Điện' }, { id: 'd2', name: 'Mạng và CNTT' }],
  categories: [{ id: 'c1', code: 'ELEC.01', name: 'Dây dẫn', disciplineId: 'd1' }, { id: 'c2', code: 'NET.01', name: 'Nhân công', disciplineId: 'd2' }],
  costs: [
    { kind: 'DIRECT', category: 'DIRECT_TRANSPORT', name: 'Vận chuyển', computedAmount: '20000000', mode: 'AMOUNT', rate: null, base: null, note: null },
    { kind: 'INDIRECT', category: 'PROJECT_MANAGEMENT', name: 'Quản lý', computedAmount: '30000000', mode: 'AMOUNT', rate: null, base: null, note: null },
    { kind: 'INDIRECT', category: 'OTHER_INDIRECT', name: 'Chi phí khác', computedAmount: '10000000', mode: 'AMOUNT', rate: null, base: null, note: null },
  ],
  lines: [
    { code: 'BOQ-0001', name: 'Cáp điện Cu/PVC 2×2,5mm²', description: null, brand: null, model: null, origin: 'Việt Nam', unitName: 'm', itemType: 'MATERIAL', quantity: '1000', taxCode: 'VAT8', categoryId: 'c1', disciplineId: 'd1', overrideNote: null,
      calc: { directCost: '500000000', allocatedCost: '50000000', fullCost: '550000000', appliedMargin: '0.2', marginSource: 'PROJECT', unitSellPrice: '687500', sellAmount: '687500000', discount: '0', netAmount: '687500000', vat: '55000000', profit: '137500000', actualMargin: '0.2' } },
    { code: 'BOQ-0002', name: 'Nhân công kéo cáp, đấu nối', description: null, brand: null, model: null, origin: null, unitName: 'gói', itemType: 'LABOR', quantity: '1', taxCode: 'VAT10', categoryId: 'c2', disciplineId: 'd2', overrideNote: null,
      calc: { directCost: '100000000', allocatedCost: '10000000', fullCost: '110000000', appliedMargin: '0.2', marginSource: 'PROJECT', unitSellPrice: '137500000', sellAmount: '137500000', discount: '0', netAmount: '137500000', vat: '13750000', profit: '27500000', actualMargin: '0.2' } },
  ],
  result: {
    boqDirect: '600000000', extraDirect: '20000000', directTotal: '620000000', indirectTotal: '40000000', contingency: '0', totalCost: '660000000', sellBeforeDiscount: '825000000',
    discountTotal: '0', sellingPrice: '825000000', profit: '165000000', actualMargin: '0.2', targetMargin: '0.2', marginGap: '0', vatTotal: '68750000',
    vatByRate: [{ key: 'VAT8', rate: '0.08', base: '687500000', vat: '55000000' }], vatComplete: true, totalPayment: '893750000',
    byDiscipline: { d1: { directCost: '500000000', fullCost: '550000000', netAmount: '687500000', profit: '137500000', actualMargin: '0.2', targetMargin: '0.2', costShare: '0.833333', lines: 1 } },
    byItemType: {}, bySupplier: {}, warnings: [],
  },
  budget: { budgetVnd: '850000000', overBudget: true },
  boqRevisionNo: 1,
};


export const sampleBoq: BoqSource = {
  project: { code: 'DA-2026-0001', name: 'Cải tạo văn phòng tầng 5', customerName: 'Công ty Khách Hàng Đông Á' },
  disciplines: sampleEstimate.disciplines,
  categories: sampleEstimate.categories,
  items: [
    { code: 'BOQ-0001', name: 'Cáp điện Cu/PVC 2×2,5mm²', description: 'Ruột đồng, cách điện PVC', brand: 'Cadivi', model: 'VCm', origin: 'Việt Nam', unitName: 'm',
      quantity: '1000', unitCost: '500000', costAmount: '500000000', note: null, categoryId: 'c1', status: 'APPROVED' },
    { code: 'BOQ-0002', name: 'Nhân công kéo cáp, đấu nối', description: null, brand: null, model: null, origin: null, unitName: 'gói',
      quantity: '1', unitCost: '100000000', costAmount: '100000000', note: null, categoryId: 'c2', status: 'DRAFT' },
  ],
  summary: {
    total: { total: '600000000', lines: 2, incompleteLines: 0 },
    byDiscipline: { d1: { total: '500000000' }, d2: { total: '100000000' } },
    byCategory: { c1: { total: '500000000' }, c2: { total: '100000000' } },
  },
  lastRevisionNo: 1,
  hasUnsavedChanges: false,
};

/** Thông tin công ty cho FILE MẪU: chỉ tên là thật; các trường khác là ô giữ chỗ để người dùng điền ở Cài đặt hệ thống. */
export const templateCompany: CompanyHeader = {
  name: 'Công ty Cổ phần SatiGroup', address: '[Địa chỉ công ty]', taxCode: '[Mã số thuế]', phone: '[Điện thoại]', email: '[Email]', website: '[Website]',
  bankAccount: '[Số tài khoản]', bankName: '[Ngân hàng – chi nhánh]', representative: '[Họ tên người ký]', representativeTitle: '[Chức vụ]',
};
