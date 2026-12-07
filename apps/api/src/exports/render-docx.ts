import {
  AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, Packer, PageNumber, PageOrientation, Paragraph, ShadingType,
  Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx';
import { DocModel, DocRow, DocTable, formatCell } from './doc-model';

const FONT = 'Arial';
const NAVY = '1E3A5F';
const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number; color?: string } = {}) =>
  new TextRun({ text, font: FONT, size: (o.size ?? 10) * 2, bold: o.bold, italics: o.italics, color: o.color });
/** Văn bản nhiều dòng → nhiều TextRun có ngắt dòng */
const runs = (text: string, o: Parameters<typeof run>[1] = {}) =>
  text.split('\n').map((t, i) => new TextRun({ text: t, font: FONT, size: (o?.size ?? 10) * 2, bold: o?.bold, italics: o?.italics, color: o?.color, break: i ? 1 : undefined }));
const para = (children: TextRun[], align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT, after = 60) =>
  new Paragraph({ children, alignment: align, spacing: { after } });

const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: 'B0B7C3' };
const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };

function table(t: DocTable, totalTwips: number): Table {
  const sum = t.columns.reduce((a, c) => a + c.width, 0);
  const widths = t.columns.map((c) => Math.floor((c.width / sum) * totalTwips));
  const head = new TableRow({
    tableHeader: true,
    children: t.columns.map((c, i) => new TableCell({
      width: { size: widths[i], type: WidthType.DXA }, borders, verticalAlign: VerticalAlign.CENTER,
      shading: { type: ShadingType.CLEAR, fill: NAVY, color: 'auto' },
      children: [para([run(c.header, { bold: true, color: 'FFFFFF', size: 9 })], AlignmentType.CENTER, 0)],
    })),
  });
  const labelIdx = Math.max(0, t.columns.findIndex((c) => c.key === t.labelKey));
  const body = t.rows.map((row: DocRow) => new TableRow({
    cantSplit: true,
    children: t.columns.map((c, i) => {
      const isLabel = row.type !== 'item' && i === labelIdx;
      const text = isLabel ? (row as { label: string }).label : formatCell(row.values?.[c.key], c.kind);
      const align = isLabel ? AlignmentType.LEFT : c.kind === 'center' ? AlignmentType.CENTER : c.kind && c.kind !== 'text' ? AlignmentType.RIGHT : AlignmentType.LEFT;
      const fill = row.type === 'group' ? (row.level === 1 ? 'DCE6F2' : 'F2F5F9') : row.type === 'subtotal' ? 'DCE6F2' : undefined;
      return new TableCell({
        width: { size: widths[i], type: WidthType.DXA }, borders,
        shading: fill ? { type: ShadingType.CLEAR, fill, color: 'auto' } : undefined,
        children: [para(runs(text, { bold: row.type !== 'item', size: 9 }), align, 0)],
      });
    }),
  }));
  return new Table({ rows: [head, ...body], layout: TableLayoutType.FIXED, width: { size: totalTwips, type: WidthType.DXA }, columnWidths: widths });
}

export async function renderDocx(m: DocModel): Promise<Buffer> {
  const landscape = m.orientation === 'landscape';
  // A4: 11906 × 16838 twips, lề 720 (1,27 cm)
  const pageW = landscape ? 16838 : 11906;
  const contentW = pageW - 2 * 720;
  const children: (Paragraph | Table)[] = [];
  if (m.company) {
    const headRuns: (TextRun | ImageRun)[] = [];
    if (m.logo) headRuns.push(new ImageRun({ type: m.logo.ext === 'png' ? 'png' : 'jpg', data: m.logo.data, transformation: { width: 110, height: 55 } }));
    children.push(new Paragraph({ children: headRuns.length ? headRuns : [run('')] }));
    children.push(para([run(m.company.name.toUpperCase(), { bold: true, size: 12, color: NAVY })], AlignmentType.LEFT, 0));
    const info = [m.company.address, [m.company.taxCode && `MST: ${m.company.taxCode}`, m.company.phone && `ĐT: ${m.company.phone}`, m.company.email, m.company.website].filter(Boolean).join(' · ')].filter(Boolean);
    for (const i of info) children.push(para([run(i as string, { size: 9 })], AlignmentType.LEFT, 0));
  }
  if (m.confidential) children.push(para([run(m.confidential, { bold: true, color: 'C00000' })], AlignmentType.CENTER, 60));
  if (m.draftMark) children.push(para([run(m.draftMark, { bold: true, color: 'C00000' })], AlignmentType.CENTER, 60));
  children.push(para([run(m.title, { bold: true, size: 16, color: NAVY })], AlignmentType.CENTER, 40));
  if (m.subtitle) children.push(para([run(m.subtitle, { italics: true })], AlignmentType.CENTER, 160));
  for (const x of m.meta) children.push(para([run(`${x.label}: `, { bold: true }), run(x.value)], AlignmentType.LEFT, 20));
  for (const line of m.intro ?? []) children.push(para([run(line, { italics: true })], AlignmentType.LEFT, 40));
  m.tables.forEach((t, ti) => {
    children.push(para([run(ti === 0 ? '' : t.title, { bold: true, size: 11, color: NAVY })], AlignmentType.LEFT, 80));
    children.push(table(t, contentW));
    if (ti === 0) {
      children.push(para([run('')]));
      const totals = new Table({
        layout: TableLayoutType.FIXED, width: { size: Math.floor(contentW * 0.6), type: WidthType.DXA }, alignment: AlignmentType.RIGHT,
        columnWidths: [Math.floor(contentW * 0.36), Math.floor(contentW * 0.24)],
        rows: m.totals.map((tot) => new TableRow({
          children: [
            new TableCell({ borders, children: [para([run(tot.label, { bold: tot.strong })], AlignmentType.LEFT, 0)] }),
            new TableCell({ borders, children: [para([run(formatCell(tot.value, tot.kind ?? 'money'), { bold: tot.strong })], AlignmentType.RIGHT, 0)] }),
          ],
        })),
      });
      children.push(totals);
      if (m.amountInWords) children.push(para([run(m.amountInWords, { italics: true })], AlignmentType.LEFT, 120));
    }
  });
  for (const s of m.sections) {
    children.push(para([run(s.heading, { bold: true, size: 11, color: NAVY })], AlignmentType.LEFT, 40));
    for (const line of s.lines) children.push(para(runs(`• ${line}`), AlignmentType.LEFT, 20));
  }
  if (m.closing?.length) children.push(para([run('')], AlignmentType.LEFT, 60));
  for (const line of m.closing ?? []) children.push(para([run(line, { italics: true })], AlignmentType.LEFT, 20));
  if (m.signatures.length) {
    const w = Math.floor(contentW / m.signatures.length);
    const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    children.push(para([run('')], AlignmentType.LEFT, 200));
    children.push(new Table({
      layout: TableLayoutType.FIXED, width: { size: contentW, type: WidthType.DXA }, columnWidths: m.signatures.map(() => w),
      rows: [new TableRow({
        children: m.signatures.map((s) => new TableCell({
          borders: { top: none, bottom: none, left: none, right: none },
          children: [
            para([run(s.title, { bold: true })], AlignmentType.CENTER, 0),
            ...(s.subtitle ? [para([run(s.subtitle, { bold: true })], AlignmentType.CENTER, 0)] : []),
            para([run('(Ký, ghi rõ họ tên)', { italics: true, size: 9 })], AlignmentType.CENTER, 900),
            para([run(s.name ?? '', { bold: true })], AlignmentType.CENTER, 0),
          ],
        })),
      })],
    }));
  }
  const doc = new Document({
    creator: 'SATI AI Project Estimator', title: m.title, description: m.subtitle,
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections: [{
      properties: { page: { size: { orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT, width: 11906, height: 16838 }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
      headers: m.confidential ? { default: new Header({ children: [para([run(m.confidential, { bold: true, size: 8, color: 'C00000' })], AlignmentType.RIGHT, 0)] }) } : undefined,
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [run(`${m.footer} · Trang `, { size: 8 }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16 }), run(' / ', { size: 8 }), new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 16 })],
          })],
        }),
      },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}
