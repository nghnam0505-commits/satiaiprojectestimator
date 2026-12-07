import { AI_ORIGINS, BOQ_ITEM_TYPES, DESIGN_SECTIONS, DESIGN_STATUSES, type AiPoint, type DesignContent, type DesignSectionKey, type DesignStatus } from '@sati/shared-types';
import { CompanyHeader, DocColumn, DocModel, DocRow, vnDate, vnDateTime } from './doc-model';

const EXPORT_FOOTER = 'Xuất từ SATI AI Project Estimator';
const DRAFT = 'BẢN NHÁP – PHƯƠNG ÁN CHƯA DUYỆT';

const originLabel = (o: string) => AI_ORIGINS[o as keyof typeof AI_ORIGINS] ?? o;
const pointLine = (p: AiPoint) => `- ${p.text} [${originLabel(p.origin)}${p.source ? ` – ${p.source}` : ''}]`;

export interface DesignDocOption {
  code: string;
  title: string;
  status: DesignStatus;
  discipline: { name: string };
  revisionNo: number;
  revisionAt: Date;
  content: DesignContent;
  /** Phiên bản này đã được người thật duyệt? */
  approved: boolean;
  approval: { approverName: string | null; at: Date } | null;
}
export interface DesignDocProject { code: string; name: string; customerName: string | null }

function sections(c: DesignContent, keys: DesignSectionKey[]) {
  return keys.filter((k) => c[k].length).map((k) => ({ heading: DESIGN_SECTIONS[k], lines: c[k].map(pointLine) }));
}

/** 11.1 Thuyết minh đề xuất kỹ thuật – theo một phương án. KHÔNG có giá. */
export function buildTechnicalProposalDoc(p: DesignDocProject, o: DesignDocOption, company: CompanyHeader | null, logo: DocModel['logo'], at: Date): DocModel {
  const columns: DocColumn[] = [
    { key: 'no', header: 'STT', width: 6, kind: 'center' },
    { key: 'name', header: 'Hạng mục', width: 30 },
    { key: 'spec', header: 'Thông số kỹ thuật', width: 40 },
    { key: 'type', header: 'Loại', width: 12 },
    { key: 'unit', header: 'ĐVT', width: 8, kind: 'center' },
    { key: 'qty', header: 'Khối lượng', width: 11, kind: 'qty' },
    { key: 'basis', header: 'Cơ sở khối lượng / nguồn', width: 28 },
  ];
  const rows: DocRow[] = o.content.items.map((i, idx) => ({
    type: 'item',
    values: {
      no: String(idx + 1), name: i.name, spec: i.spec, type: BOQ_ITEM_TYPES[i.itemType as keyof typeof BOQ_ITEM_TYPES] ?? i.itemType, unit: i.unit, qty: i.quantity,
      basis: [i.quantity ? i.quantityBasis : 'Chưa có khối lượng – cần bóc tách', `${originLabel(i.origin)}${i.source ? ` – ${i.source}` : ''}`].filter(Boolean).join('\n'),
    },
  }));
  return {
    title: 'THUYẾT MINH ĐỀ XUẤT KỸ THUẬT',
    subtitle: `${o.code} – ${o.title}`,
    draftMark: o.approved ? undefined : DRAFT,
    orientation: 'landscape', company, logo,
    meta: [
      { label: 'Dự án', value: `${p.code} – ${p.name}` },
      ...(p.customerName ? [{ label: 'Khách hàng', value: p.customerName }] : []),
      { label: 'Bộ môn', value: o.discipline.name },
      { label: 'Phiên bản', value: `R${o.revisionNo} (${vnDateTime(o.revisionAt)})` },
      { label: 'Trạng thái', value: o.approved && o.approval ? `Đã duyệt bởi ${o.approval.approverName ?? '—'} ngày ${vnDate(o.approval.at)}` : `${DESIGN_STATUSES[o.status]} – bản nháp, chưa dùng chính thức` },
      { label: 'Ngày xuất', value: vnDateTime(at) },
    ],
    intro: [o.content.summary || 'Chưa có tóm tắt phương án.', 'Tài liệu không chứa giá. Mỗi nội dung ghi kèm nguồn: Lấy từ hồ sơ / AI suy luận / Người dùng nhập / Chưa xác minh.'],
    tables: [{ title: 'Danh mục thiết bị, vật tư chính', columns, rows: rows.length ? rows : [{ type: 'item', values: { no: '', name: 'Chưa có hạng mục trong phương án' } }], labelKey: 'name' }],
    totals: [],
    sections: sections(o.content, ['requirements', 'solution', 'standards', 'constructionSteps', 'risks', 'engineeringChecks']),
    signatures: [{ title: 'NGƯỜI LẬP' }, { title: 'KỸ SƯ KIỂM TRA' }, { title: 'NGƯỜI DUYỆT', name: o.approved ? o.approval?.approverName ?? null : null }],
    footer: EXPORT_FOOTER,
  };
}

/** 11.5 Kế hoạch thi công – gộp các phương án ĐÃ DUYỆT của dự án. KHÔNG có giá. */
export function buildConstructionPlanDoc(p: DesignDocProject, options: DesignDocOption[], company: CompanyHeader | null, logo: DocModel['logo'], at: Date): DocModel {
  const columns: DocColumn[] = [
    { key: 'no', header: 'STT', width: 6, kind: 'center' },
    { key: 'phase', header: 'Giai đoạn / công việc', width: 44 },
    { key: 'days', header: 'Thời gian (ngày)', width: 13, kind: 'center' },
    { key: 'note', header: 'Ghi chú', width: 36 },
    { key: 'src', header: 'Nguồn', width: 16 },
  ];
  const rows: DocRow[] = [];
  let no = 0;
  for (const o of options) {
    rows.push({ type: 'group', level: 1, label: `${o.code} – ${o.title} (${o.discipline.name})` });
    if (!o.content.schedule.length) rows.push({ type: 'item', values: { no: '', phase: 'Chưa có tiến độ trong phương án', days: null, note: null, src: null } });
    for (const s of o.content.schedule) {
      rows.push({ type: 'item', values: { no: String(++no), phase: s.phase, days: s.durationDays ? String(s.durationDays) : 'Chưa xác định', note: s.note, src: originLabel(s.origin) } });
    }
  }
  const secs = options.flatMap((o) => {
    const out: { heading: string; lines: string[] }[] = [];
    if (o.content.constructionSteps.length) out.push({ heading: `Biện pháp / trình tự thi công – ${o.code}`, lines: o.content.constructionSteps.map(pointLine) });
    if (o.content.risks.length) out.push({ heading: `Rủi ro và biện pháp giảm thiểu – ${o.code}`, lines: o.content.risks.map(pointLine) });
    if (o.content.engineeringChecks.length) out.push({ heading: `Nội dung kỹ sư phải kiểm tra – ${o.code}`, lines: o.content.engineeringChecks.map(pointLine) });
    return out;
  });
  return {
    title: 'KẾ HOẠCH THI CÔNG',
    subtitle: `${p.code} – ${p.name}`,
    orientation: 'portrait', company, logo,
    meta: [
      { label: 'Dự án', value: `${p.code} – ${p.name}` },
      ...(p.customerName ? [{ label: 'Khách hàng', value: p.customerName }] : []),
      { label: 'Phương án', value: options.map((o) => `${o.code} R${o.revisionNo} (duyệt: ${o.approval?.approverName ?? '—'})`).join('; ') },
      { label: 'Ngày xuất', value: vnDateTime(at) },
    ],
    intro: ['Kế hoạch lập từ các phương án thiết kế đã duyệt. Thời gian “Chưa xác định” cần bổ sung trước khi triển khai.', 'Tài liệu không chứa giá.'],
    tables: [{ title: 'Tiến độ dự kiến', columns, rows, labelKey: 'phase' }],
    totals: [],
    sections: secs,
    signatures: [{ title: 'NGƯỜI LẬP' }, { title: 'CHỈ HUY TRƯỞNG / KỸ SƯ' }, { title: 'NGƯỜI DUYỆT' }],
    footer: EXPORT_FOOTER,
  };
}
