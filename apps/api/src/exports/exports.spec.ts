import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { buildInternalEstimateDoc, buildQuotationDoc, EstimateSnapshot, QuotationSnapshot } from './builders';
import { docText, fmtMoney, fmtPct, fmtQty } from './doc-model';
import { renderDocx } from './render-docx';
import { renderPdf } from './render-pdf';
import { renderXlsx } from './render-xlsx';

const company = { name: 'Công ty Kiểm Thử ABC', address: 'Số 1 Đường Thử, Quận Một', taxCode: '0101234567', phone: '028 0000 0000', email: 'kt@example.com', representative: 'Nguyễn Văn Thử', representativeTitle: 'Giám đốc' };

/** Ví dụ Phần 17.4/17.5: vật tư 500 tr, nhân công 100 tr, chi phí khác 60 tr, margin 20% */
const quotation: QuotationSnapshot = {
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

const snapshot: EstimateSnapshot = {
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

const COST_MARKERS = ['giá vốn', 'giá thành', 'lợi nhuận', 'margin', '550.000.000', '500.000.000', '660.000.000'];

describe('Định dạng số kiểu Việt Nam', () => {
  it('tiền, số lượng, tỷ lệ', () => {
    expect(fmtMoney('893750000')).toBe('893.750.000');
    expect(fmtMoney('-42250000')).toBe('-42.250.000');
    expect(fmtQty('3850.5000')).toBe('3.850,5');
    expect(fmtPct('0.156819')).toBe('15,6819%');
    expect(fmtPct('0.2')).toBe('20%');
  });
});

describe('Báo giá khách hàng – nội dung', () => {
  const m = buildQuotationDoc(quotation, company, null);
  it('không chứa giá vốn / giá thành / lợi nhuận / margin', () => {
    const t = docText(m).toLowerCase();
    for (const bad of COST_MARKERS) expect(t).not.toContain(bad);
  });
  it('tổng tiền khớp dữ liệu và có số tiền bằng chữ', () => {
    expect(m.totals.at(-1)).toMatchObject({ label: 'TỔNG THANH TOÁN', value: '893750000' });
    expect(m.amountInWords).toBe('Bằng chữ: Tám trăm chín mươi ba triệu bảy trăm năm mươi nghìn đồng.');
    expect(m.draftMark).toBeUndefined();
  });
  it('bản chưa phát hành có dấu BẢN NHÁP', () => {
    expect(buildQuotationDoc({ ...quotation, status: 'DRAFT', revisionNo: null }, company, null).draftMark).toContain('BẢN NHÁP');
  });
});

describe('Dự toán nội bộ – nội dung', () => {
  const m = buildInternalEstimateDoc(snapshot, { revisionNo: 1, createdAt: new Date('2026-12-01T10:00:00Z'), note: null, approval: 'Đã duyệt nội bộ' }, company, null);
  it('có nhãn bảo mật, giá thành 660 tr, lợi nhuận 165 tr', () => {
    expect(m.confidential).toContain('BẢO MẬT');
    const tot = Object.fromEntries(m.totals.map((t) => [t.label, t.value]));
    expect(tot['Tổng giá thành (C)']).toBe('660000000');
    expect(tot['Giá bán chưa VAT (S)']).toBe('825000000');
    expect(tot['Lợi nhuận dự kiến (P = S − C)']).toBe('165000000');
    const costRows = m.tables[1].rows.filter((r) => r.type === 'subtotal').map((r) => r.values?.amount);
    expect(costRows).toEqual(['620000000', '40000000', '660000000']);
  });
  it('tổng nhóm bộ môn = tổng các dòng', () => {
    const g = m.tables[0].rows.find((r) => r.type === 'group' && r.level === 1);
    expect(g?.values).toMatchObject({ direct: '500000000', full: '550000000', sell: '687500000', profit: '137500000' });
  });
});

describe('Xuất file thật – mở lại được, tiếng Việt đúng', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sati-export-'));
  const quote = buildQuotationDoc(quotation, company, null);
  const internal = buildInternalEstimateDoc(snapshot, { revisionNo: 1, createdAt: new Date(), note: null, approval: null }, company, null);

  it('XLSX: đọc lại được, tổng thanh toán là số 893.750.000, báo giá không có giá vốn', async () => {
    const buf = await renderXlsx(quote);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    const ws = wb.worksheets[0];
    const cells: unknown[] = [];
    ws.eachRow((row) => row.eachCell((c) => cells.push(c.value)));
    expect(cells).toContain(893750000);
    expect(cells).toContain('Cáp điện Cu/PVC 2×2,5mm²\nRuột đồng, cách điện PVC\nHãng: Cadivi – Model: VCm');
    const all = cells.map(String).join('\n').toLowerCase();
    for (const bad of COST_MARKERS) expect(all).not.toContain(bad);
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load((await renderXlsx(internal)) as unknown as ExcelJS.Buffer);
    expect(wb2.worksheets.map((w) => w.name)).toEqual(['Chi tiết', 'Tổng hợp chi phí', 'Theo bộ môn', 'Theo loại chi phí', 'Theo nhà cung cấp']);
  });

  it('DOCX: là file Word hợp lệ (zip + document.xml), có chữ tiếng Việt, không có giá vốn', async () => {
    const buf = await renderDocx(quote);
    const zip = await JSZip.loadAsync(buf);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('BÁO GIÁ');
    expect(xml).toContain('893.750.000');
    expect(xml).toContain('Tám trăm chín mươi ba triệu');
    for (const bad of ['Giá vốn', 'Lợi nhuận', 'Margin']) expect(xml).not.toContain(bad);
  });

  it('PDF: hợp lệ, nhúng font DejaVu, trích xuất được chữ tiếng Việt có dấu', async () => {
    const buf = await renderPdf(quote);
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    const file = path.join(dir, 'bao-gia.pdf');
    writeFileSync(file, buf);
    let txt: string | null = null;
    let fonts = '';
    try {
      txt = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
      fonts = execFileSync('pdffonts', [file], { encoding: 'utf8' });
    } catch {
      console.warn('Không có poppler-utils (pdftotext) – bỏ qua phần đọc lại PDF');
    }
    if (txt !== null) {
      expect(txt).toContain('TỔNG THANH TOÁN');
      expect(txt).toContain('893.750.000');
      expect(txt).toContain('Kính gửi');
      expect(txt).toContain('Điều khoản thương mại');
      expect(txt.toLowerCase()).not.toContain('giá vốn');
      expect(fonts).toMatch(/DejaVuSans/);
      expect(fonts).toMatch(/yes\s+yes/); // emb + sub
    }
    const internalPdf = await renderPdf(internal);
    expect(internalPdf.length).toBeGreaterThan(5000);
  });
});
