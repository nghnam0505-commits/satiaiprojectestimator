import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { buildInternalEstimateDoc, buildQuotationDoc } from './builders';
import { sampleCompany as company, sampleEstimate as snapshot, sampleQuotation as quotation } from './sample-data';
import { docText, fmtMoney, fmtPct, fmtQty } from './doc-model';
import { renderDocx } from './render-docx';
import { renderPdf } from './render-pdf';
import { renderXlsx } from './render-xlsx';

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

describe('Mẫu chuẩn SatiGroup v1', () => {
  it('báo giá: lời mở đầu, đơn vị tiền, thông tin chuyển khoản, câu kết, ô ký có chức vụ', () => {
    const m = buildQuotationDoc(quotation, { ...company, bankAccount: '0123456789', bankName: 'Ngân hàng Thử' }, null);
    expect(m.intro?.join(' ')).toContain('Đơn vị tiền: đồng (VND)');
    expect(m.sections.find((s) => s.heading === 'Thông tin thanh toán')?.lines.join(' ')).toContain('0123456789');
    expect(m.closing).toEqual(['Rất mong nhận được sự hợp tác của Quý khách.']);
    expect(m.signatures[0]).toMatchObject({ title: 'ĐẠI DIỆN CÔNG TY', subtitle: 'GIÁM ĐỐC', name: 'Nguyễn Văn Thử' });
  });
  it('không khai báo tài khoản → không in mục thông tin thanh toán', () => {
    expect(buildQuotationDoc(quotation, company, null).sections.map((s) => s.heading)).not.toContain('Thông tin thanh toán');
  });
  it('dự toán nội bộ có 3 ô ký: lập, kiểm tra, duyệt', () => {
    const m = buildInternalEstimateDoc(snapshot, { revisionNo: 2, createdAt: new Date(), note: null, approval: null }, company, null);
    expect(m.signatures.map((s) => s.title)).toEqual(['NGƯỜI LẬP', 'NGƯỜI KIỂM TRA', 'NGƯỜI DUYỆT']);
  });
});
