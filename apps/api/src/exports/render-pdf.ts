import { existsSync } from 'node:fs';
import * as path from 'node:path';
import PDFDocument from 'pdfkit';
import { DocModel, DocRow, DocTable, formatCell } from './doc-model';

/** Font DejaVu Sans (đủ dấu tiếng Việt) đi kèm mã nguồn ở apps/api/assets/fonts – không phụ thuộc font hệ điều hành. */
export function fontDir(): string {
  const candidates = [
    process.env.SATI_FONT_DIR,
    path.resolve(__dirname, '..', '..', 'assets', 'fonts'),
    path.resolve(__dirname, '..', '..', '..', 'assets', 'fonts'),
    path.resolve(process.cwd(), 'assets', 'fonts'),
    path.resolve(process.cwd(), 'apps', 'api', 'assets', 'fonts'),
  ].filter((x): x is string => !!x);
  const found = candidates.find((d) => existsSync(path.join(d, 'DejaVuSans.ttf')));
  if (!found) throw new Error('Không tìm thấy font DejaVuSans.ttf (apps/api/assets/fonts) – cần để xuất PDF tiếng Việt');
  return found;
}

const NAVY = '#1E3A5F';
const RED = '#C00000';
const LINE = '#B0B7C3';

export async function renderPdf(m: DocModel): Promise<Buffer> {
  const dir = fontDir();
  const doc = new PDFDocument({
    size: 'A4', layout: m.orientation, margins: { top: 40, bottom: 46, left: 36, right: 36 }, bufferPages: true,
    info: { Title: m.title, Subject: m.subtitle ?? '', Creator: 'SATI AI Project Estimator', Producer: 'SATI AI Project Estimator' },
  });
  doc.registerFont('R', path.join(dir, 'DejaVuSans.ttf'));
  doc.registerFont('B', path.join(dir, 'DejaVuSans-Bold.ttf'));
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });

  const left = doc.page.margins.left;
  const contentW = doc.page.width - left - doc.page.margins.right;
  const bottomLimit = () => doc.page.height - doc.page.margins.bottom;
  const text = (s: string, o: { font?: 'R' | 'B'; size?: number; color?: string; align?: 'left' | 'center' | 'right'; x?: number; width?: number; gap?: number } = {}) => {
    doc.font(o.font ?? 'R').fontSize(o.size ?? 9).fillColor(o.color ?? '#000');
    doc.text(s, o.x ?? left, doc.y, { width: o.width ?? contentW, align: o.align ?? 'left' });
    if (o.gap) doc.moveDown(o.gap);
  };
  const ensure = (h: number) => { if (doc.y + h > bottomLimit()) doc.addPage(); };

  // ── Đầu trang ──
  const top = doc.y;
  let textX = left;
  if (m.logo) {
    try { doc.image(m.logo.data, left, top, { fit: [90, 45] }); textX = left + 100; } catch { /* logo lỗi định dạng: bỏ qua, không chặn xuất file */ }
  }
  if (m.company) {
    doc.y = top;
    text(m.company.name.toUpperCase(), { font: 'B', size: 11, color: NAVY, x: textX, width: contentW - (textX - left) });
    const info = [m.company.address, [m.company.taxCode && `MST: ${m.company.taxCode}`, m.company.phone && `ĐT: ${m.company.phone}`, m.company.email, m.company.website].filter(Boolean).join(' · ')].filter(Boolean);
    for (const i of info) text(i as string, { size: 8, x: textX, width: contentW - (textX - left) });
  }
  doc.y = Math.max(doc.y, top + (m.logo ? 50 : 0)) + 8;
  if (m.confidential) text(m.confidential, { font: 'B', color: RED, align: 'center' });
  if (m.draftMark) text(m.draftMark, { font: 'B', color: RED, align: 'center' });
  text(m.title, { font: 'B', size: 15, color: NAVY, align: 'center' });
  if (m.subtitle) text(m.subtitle, { size: 9, align: 'center', gap: 0.6 });
  for (const x of m.meta) {
    const y = doc.y;
    doc.font('B').fontSize(9).fillColor('#000').text(`${x.label}:`, left, y, { width: 110 });
    const h1 = doc.y - y;
    doc.font('R').text(x.value, left + 112, y, { width: contentW - 112 });
    doc.y = Math.max(doc.y, y + h1);
  }
  if (m.intro?.length) doc.moveDown(0.4);
  for (const line of m.intro ?? []) { doc.moveDown(0.1); doc.font('R').fontSize(9).fillColor('#000').text(line, left, doc.y, { width: contentW, oblique: true } as PDFKit.Mixins.TextOptions); }
  doc.moveDown(0.6);

  m.tables.forEach((t, ti) => {
    if (ti > 0) { ensure(60); doc.moveDown(0.8); text(t.title, { font: 'B', size: 11, color: NAVY, gap: 0.3 }); }
    drawTable(doc, t, left, contentW, bottomLimit);
    if (ti === 0) drawTotals();
  });

  function drawTotals() {
    doc.moveDown(0.6);
    const labelW = contentW * 0.4;
    const valW = contentW * 0.2;
    const x0 = left + contentW - labelW - valW;
    for (const tot of m.totals) {
      ensure(16);
      const y = doc.y;
      doc.font(tot.strong ? 'B' : 'R').fontSize(9).fillColor('#000');
      doc.text(tot.label, x0, y, { width: labelW - 6 });
      const h = doc.y - y;
      doc.text(formatCell(tot.value, tot.kind ?? 'money'), x0 + labelW, y, { width: valW, align: 'right' });
      doc.y = Math.max(doc.y, y + h) + 2;
      doc.moveTo(x0, doc.y).lineTo(x0 + labelW + valW, doc.y).strokeColor(LINE).lineWidth(0.5).stroke();
      doc.y += 2;
    }
    if (m.amountInWords) { doc.moveDown(0.3); ensure(20); doc.font('R').fontSize(9).fillColor('#000').text(m.amountInWords, left, doc.y, { width: contentW, oblique: true } as PDFKit.Mixins.TextOptions); }
  }

  for (const s of m.sections) {
    ensure(40);
    doc.moveDown(0.8);
    text(s.heading, { font: 'B', size: 10, color: NAVY, gap: 0.2 });
    for (const line of s.lines) { ensure(14); text(`• ${line}`, { size: 9 }); }
  }
  if (m.closing?.length) { ensure(30); doc.moveDown(0.8); }
  for (const line of m.closing ?? []) doc.font('R').fontSize(9).fillColor('#000').text(line, left, doc.y, { width: contentW, oblique: true } as PDFKit.Mixins.TextOptions);
  if (m.signatures.length) {
    ensure(110);
    doc.moveDown(1.5);
    const y = doc.y;
    const w = contentW / m.signatures.length;
    m.signatures.forEach((s, i) => {
      doc.font('B').fontSize(9).fillColor('#000').text(s.title, left + i * w, y, { width: w, align: 'center' });
      if (s.subtitle) doc.font('B').fontSize(9).text(s.subtitle, left + i * w, doc.y, { width: w, align: 'center' });
      doc.font('R').fontSize(8).text('(Ký, ghi rõ họ tên)', left + i * w, doc.y, { width: w, align: 'center' });
      if (s.name) doc.font('B').fontSize(9).text(s.name, left + i * w, y + 80, { width: w, align: 'center' });
    });
    doc.y = y + 100;
  }

  // ── Chân trang: số trang, nhãn bảo mật ──
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.height - 30;
    const saved = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('R').fontSize(7).fillColor('#666').text(`${m.footer} · Trang ${i + 1} / ${range.count}`, left, bottom, { width: contentW, align: 'right', lineBreak: false });
    if (m.confidential && i > 0) doc.font('B').fontSize(7).fillColor(RED).text(m.confidential, left, 18, { width: contentW, align: 'right', lineBreak: false });
    doc.page.margins.bottom = saved;
  }
  doc.end();
  return done;
}

function drawTable(doc: PDFKit.PDFDocument, t: DocTable, left: number, contentW: number, bottomLimit: () => number) {
  const sum = t.columns.reduce((a, c) => a + c.width, 0);
  const widths = t.columns.map((c) => (c.width / sum) * contentW);
  const xs = widths.map((_, i) => left + widths.slice(0, i).reduce((a, b) => a + b, 0));
  const pad = 3;
  const fontSize = 7.5;
  const labelIdx = Math.max(0, t.columns.findIndex((c) => c.key === t.labelKey));

  const drawHeader = () => {
    doc.font('B').fontSize(fontSize);
    const h = Math.max(...t.columns.map((c, i) => doc.heightOfString(c.header, { width: widths[i] - 2 * pad }))) + 2 * pad;
    const y = doc.y;
    doc.rect(left, y, contentW, h).fill(NAVY);
    t.columns.forEach((c, i) => doc.fillColor('#FFFFFF').font('B').fontSize(fontSize).text(c.header, xs[i] + pad, y + pad, { width: widths[i] - 2 * pad, align: 'center' }));
    doc.y = y + h;
  };
  const cellText = (row: DocRow, i: number) => {
    const c = t.columns[i];
    if (row.type !== 'item' && i === labelIdx) return (row as { label: string }).label;
    return formatCell(row.values?.[c.key], c.kind);
  };
  drawHeader();
  for (const row of t.rows) {
    const bold = row.type !== 'item';
    doc.font(bold ? 'B' : 'R').fontSize(fontSize);
    const h = Math.max(12, ...t.columns.map((_, i) => doc.heightOfString(cellText(row, i) || ' ', { width: widths[i] - 2 * pad }))) + 2 * pad;
    if (doc.y + h > bottomLimit()) { doc.addPage(); drawHeader(); }
    const y = doc.y;
    const fill = row.type === 'group' ? (row.level === 1 ? '#DCE6F2' : '#F2F5F9') : row.type === 'subtotal' ? '#DCE6F2' : null;
    if (fill) doc.rect(left, y, contentW, h).fill(fill);
    t.columns.forEach((c, i) => {
      const isLabel = row.type !== 'item' && i === labelIdx;
      const align = isLabel ? 'left' : c.kind === 'center' ? 'center' : c.kind && c.kind !== 'text' ? 'right' : 'left';
      doc.fillColor('#000').font(bold ? 'B' : 'R').fontSize(fontSize).text(cellText(row, i), xs[i] + pad, y + pad, { width: widths[i] - 2 * pad, align });
      doc.rect(xs[i], y, widths[i], h).strokeColor(LINE).lineWidth(0.5).stroke();
    });
    doc.y = y + h;
  }
}
