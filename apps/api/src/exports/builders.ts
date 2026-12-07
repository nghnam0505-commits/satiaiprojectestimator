import { vndInWords } from '@sati/calculation-engine';
import { BOQ_ITEM_TYPES, COST_CATEGORY_LABELS } from '@sati/shared-types';
import type { CustomerView } from '../estimates/customer-view';
import { CompanyHeader, DocColumn, DocModel, DocRow, DocTotal, fmtPct, roman, vnDate, vnDateTime } from './doc-model';

const EXPORT_FOOTER = 'Xuất từ SATI AI Project Estimator';

interface Grouping {
  disciplines: { id: string; name: string }[];
  categories: { id: string; code: string; name: string; disciplineId: string }[];
}

/** Xếp dòng theo bộ môn (I, II…) → nhóm (1, 2…) → dòng, kèm dòng tổng nhóm / bộ môn. */
function groupedRows<L extends { categoryId: string }>(
  g: Grouping, lines: L[], labelKey: string, item: (l: L, no: number) => Record<string, string | null>,
  sums: { discipline: (id: string) => Record<string, string | null>; category: (id: string) => Record<string, string | null> },
): DocRow[] {
  const rows: DocRow[] = [];
  let no = 0;
  let di = 0;
  for (const d of g.disciplines) {
    const cats = g.categories.filter((c) => c.disciplineId === d.id && lines.some((l) => l.categoryId === c.id));
    if (!cats.length) continue;
    di += 1;
    rows.push({ type: 'group', level: 1, label: `${roman(di)}. ${d.name.toUpperCase()}`, values: sums.discipline(d.id) });
    cats.forEach((c, ci) => {
      rows.push({ type: 'group', level: 2, label: `${ci + 1}. ${c.name}`, values: sums.category(c.id) });
      for (const l of lines.filter((x) => x.categoryId === c.id)) rows.push({ type: 'item', values: item(l, ++no) });
    });
  }
  void labelKey;
  return rows;
}

const describe = (l: { name: string; description: string | null; brand: string | null; model: string | null }) =>
  [l.name, l.description, [l.brand && `Hãng: ${l.brand}`, l.model && `Model: ${l.model}`].filter(Boolean).join(' – ')].filter(Boolean).join('\n');

// ───────── 11.2 BOQ chi tiết (nội bộ – giá vốn) ─────────
export interface BoqSource extends Grouping {
  project: { code: string; name: string; customerName?: string | null };
  items: {
    code: string; name: string; description: string | null; brand: string | null; model: string | null; origin: string | null; unitName: string | null;
    quantity: string | null; unitCost: string | null; costAmount: string | null; note: string | null; categoryId: string; status: string;
  }[];
  summary: { total: { total: string; lines: number; incompleteLines: number }; byDiscipline: Record<string, { total: string }>; byCategory: Record<string, { total: string }> };
  lastRevisionNo: number | null;
  hasUnsavedChanges: boolean;
}

export function buildBoqDoc(src: BoqSource, company: CompanyHeader | null, logo: DocModel['logo'], at: Date): DocModel {
  const columns: DocColumn[] = [
    { key: 'no', header: 'STT', width: 7, kind: 'center' },
    { key: 'code', header: 'Mã hạng mục', width: 12 },
    { key: 'desc', header: 'Mô tả', width: 46 },
    { key: 'origin', header: 'Xuất xứ', width: 11 },
    { key: 'unit', header: 'ĐVT', width: 8, kind: 'center' },
    { key: 'qty', header: 'Số lượng', width: 11, kind: 'qty' },
    { key: 'price', header: 'Đơn giá vốn', width: 15, kind: 'money' },
    { key: 'amount', header: 'Thành tiền', width: 17, kind: 'money' },
    { key: 'note', header: 'Ghi chú', width: 18 },
  ];
  const rows = groupedRows(src, src.items, 'desc', (l, no) => ({
    no: String(no), code: l.code, desc: describe(l), origin: l.origin, unit: l.unitName, qty: l.quantity, price: l.unitCost, amount: l.costAmount,
    note: [l.note, l.costAmount === null ? 'Chưa đủ khối lượng/giá vốn' : null, l.status === 'APPROVED' ? 'Đã duyệt' : null].filter(Boolean).join('; ') || null,
  }), {
    discipline: (id) => ({ amount: src.summary.byDiscipline[id]?.total ?? null }),
    category: (id) => ({ amount: src.summary.byCategory[id]?.total ?? null }),
  });
  const revLabel = src.lastRevisionNo ? `Phiên bản gần nhất R${src.lastRevisionNo}${src.hasUnsavedChanges ? ' (có thay đổi sau phiên bản này)' : ''}` : 'Chưa lưu phiên bản';
  return {
    title: 'BẢNG KHỐI LƯỢNG CHI TIẾT (BOQ)', subtitle: `${src.project.code} – ${src.project.name}`,
    confidential: 'TÀI LIỆU NỘI BỘ – CÓ GIÁ VỐN, KHÔNG GỬI KHÁCH HÀNG', orientation: 'landscape', company, logo,
    meta: [
      { label: 'Dự án', value: `${src.project.code} – ${src.project.name}` },
      ...(src.project.customerName ? [{ label: 'Khách hàng', value: src.project.customerName }] : []),
      { label: 'Dữ liệu', value: `Theo BOQ hiện tại lúc xuất (${vnDateTime(at)}). ${revLabel}` },
      { label: 'Số dòng', value: `${src.items.length} (${src.summary.total.incompleteLines} dòng chưa đủ dữ liệu – không tính vào tổng)` },
    ],
    tables: [{ title: 'BOQ', columns, rows, labelKey: 'desc' }],
    totals: [{ label: 'TỔNG GIÁ VỐN BOQ', value: src.summary.total.total, kind: 'money', strong: true }],
    intro: ['Đơn vị tiền: đồng (VND). Giá vốn chưa gồm thuế GTGT.'],
    sections: [], signatures: [{ title: 'NGƯỜI LẬP' }, { title: 'NGƯỜI KIỂM TRA' }],
    footer: EXPORT_FOOTER,
  };
}

// ───────── 11.3 Dự toán nội bộ (bảo mật) ─────────
type Fin = { directCost: string; fullCost: string; netAmount: string; profit: string; actualMargin: string | null; targetMargin: string | null; costShare: string | null; lines: number };
export interface EstimateSnapshot extends Grouping {
  project: { code: string; name: string; budgetVnd: string | null; customer?: { name: string } | null };
  settings: { targetMargin: string | null; discountRate: string | null; discountAmount: string | null; contingencyMode: string; contingencyRate: string | null; contingencyAmount: string | null; contingencyBase: string | null; contingencyNote: string | null; note: string | null };
  costs: { kind: string; category: string; name: string; computedAmount: string | null; mode: string; rate: string | null; base: string | null; note: string | null }[];
  lines: {
    code: string; name: string; description: string | null; brand: string | null; model: string | null; origin: string | null; unitName: string | null; itemType: string;
    quantity: string | null; taxCode: string | null; categoryId: string; disciplineId: string | null; overrideNote: string | null;
    calc: { directCost: string; allocatedCost: string; fullCost: string; appliedMargin: string | null; marginSource: string; unitSellPrice: string | null; sellAmount: string | null; discount: string; netAmount: string | null; vat: string | null; profit: string | null; actualMargin: string | null } | null;
  }[];
  result: {
    boqDirect: string; extraDirect: string; directTotal: string; indirectTotal: string; contingency: string; totalCost: string; sellBeforeDiscount: string;
    discountTotal: string; sellingPrice: string; profit: string; actualMargin: string | null; targetMargin: string | null; marginGap: string | null;
    vatTotal: string; vatByRate: { key: string; rate: string | null; base: string; vat: string }[]; vatComplete: boolean; totalPayment: string;
    byDiscipline: Record<string, Fin>; byItemType: Record<string, Fin>; bySupplier: Record<string, Fin>;
    warnings: { code: string; message: string }[];
  };
  budget: { budgetVnd: string | null; overBudget: boolean };
  boqRevisionNo: number | null;
}

export function buildInternalEstimateDoc(
  snap: EstimateSnapshot, rev: { revisionNo: number; createdAt: Date; note: string | null; approval: string | null },
  company: CompanyHeader | null, logo: DocModel['logo'],
): DocModel {
  const c = (k: string, header: string, width: number, kind?: DocColumn['kind']): DocColumn => ({ key: k, header, width, kind });
  const columns = [
    c('no', 'STT', 6, 'center'), c('desc', 'Hạng mục', 32), c('unit', 'ĐVT', 7, 'center'), c('qty', 'SL', 9, 'qty'),
    c('direct', 'Giá vốn', 15, 'money'), c('alloc', 'CP phân bổ', 13, 'money'), c('full', 'Giá thành', 15, 'money'), c('margin', 'Margin', 8, 'pct'),
    c('price', 'Đơn giá bán', 14, 'money'), c('sell', 'Thành tiền bán', 15, 'money'), c('profit', 'Lợi nhuận', 14, 'money'), c('actual', 'Margin TT', 9, 'pct'), c('tax', 'Thuế', 10, 'center'),
  ];
  const lines = snap.lines.filter((l) => l.calc);
  const sumBy = (pred: (l: (typeof lines)[number]) => boolean) => {
    let direct = 0n, full = 0n, sell = 0n, profit = 0n;
    for (const l of lines.filter(pred)) {
      direct += BigInt(l.calc!.directCost); full += BigInt(l.calc!.fullCost);
      sell += BigInt(l.calc!.sellAmount ?? '0'); profit += BigInt(l.calc!.profit ?? '0');
    }
    return { direct: String(direct), full: String(full), sell: String(sell), profit: String(profit) };
  };
  const rows = groupedRows(snap, lines, 'desc', (l, no) => ({
    no: String(no), desc: `${l.code} · ${l.name}${l.overrideNote ? `\nGiá nhập tay: ${l.overrideNote}` : ''}`, unit: l.unitName, qty: l.quantity,
    direct: l.calc!.directCost, alloc: l.calc!.allocatedCost, full: l.calc!.fullCost, margin: l.calc!.appliedMargin,
    price: l.calc!.unitSellPrice, sell: l.calc!.sellAmount, profit: l.calc!.profit, actual: l.calc!.actualMargin, tax: l.taxCode,
  }), {
    discipline: (id) => sumBy((l) => l.disciplineId === id),
    category: (id) => sumBy((l) => l.categoryId === id),
  });

  const costRows: DocRow[] = [
    { type: 'item', values: { item: 'Giá vốn BOQ (vật tư, thiết bị, nhân công, vật tư phụ, dịch vụ)', basis: '', amount: snap.result.boqDirect } },
    ...snap.costs.filter((x) => x.kind === 'DIRECT').map((x) => ({ type: 'item' as const, values: { item: `${COST_CATEGORY_LABELS[x.category] ?? x.category}: ${x.name}`, basis: costBasis(x), amount: x.computedAmount } })),
    { type: 'subtotal', label: 'Tổng chi phí trực tiếp', values: { amount: snap.result.directTotal } },
    ...snap.costs.filter((x) => x.kind === 'INDIRECT').map((x) => ({ type: 'item' as const, values: { item: `${COST_CATEGORY_LABELS[x.category] ?? x.category}: ${x.name}`, basis: costBasis(x), amount: x.computedAmount } })),
    { type: 'subtotal', label: 'Tổng chi phí gián tiếp', values: { amount: snap.result.indirectTotal } },
    { type: 'item', values: { item: 'Chi phí dự phòng', basis: contingencyBasis(snap.settings), amount: snap.result.contingency } },
    { type: 'subtotal', label: 'TỔNG GIÁ THÀNH (C)', values: { amount: snap.result.totalCost } },
  ];
  const discName = new Map(snap.disciplines.map((d) => [d.id, d.name]));
  const finRows = (data: Record<string, Fin>, name: (k: string) => string): DocRow[] =>
    Object.entries(data).map(([k, f]) => ({ type: 'item', values: { group: name(k), lines: String(f.lines), full: f.fullCost, share: f.costShare, sell: f.netAmount, profit: f.profit, actual: f.actualMargin, target: f.targetMargin } }));
  const finCols = [c('group', 'Nhóm', 34), c('lines', 'Số dòng', 8, 'center'), c('full', 'Giá thành', 16, 'money'), c('share', 'Tỷ trọng', 10, 'pct'), c('sell', 'Giá bán (sau CK)', 16, 'money'), c('profit', 'Lợi nhuận', 16, 'money'), c('actual', 'Margin TT', 10, 'pct'), c('target', 'Mục tiêu', 10, 'pct')];
  const r = snap.result;
  const totals: DocTotal[] = [
    { label: 'Tổng giá thành (C)', value: r.totalCost, kind: 'money' },
    { label: 'Margin mục tiêu', value: r.targetMargin ?? 'Theo bộ môn / nhóm', kind: r.targetMargin ? 'pct' : 'text' },
    { label: 'Giá bán trước chiết khấu', value: r.sellBeforeDiscount, kind: 'money' },
    { label: 'Chiết khấu / giảm giá', value: r.discountTotal, kind: 'money' },
    { label: 'Giá bán chưa VAT (S)', value: r.sellingPrice, kind: 'money', strong: true },
    { label: 'Lợi nhuận dự kiến (P = S − C)', value: r.profit, kind: 'money', strong: true },
    { label: 'Margin thực tế (P / S)', value: r.actualMargin ?? '', kind: 'pct' },
    ...r.vatByRate.map((v) => ({ label: `VAT ${v.key}${v.rate !== null ? ` (${fmtPct(v.rate)})` : ''}`, value: v.vat, kind: 'money' as const })),
    { label: `Tổng VAT${r.vatComplete ? '' : ' (CHƯA ĐỦ – còn dòng chưa có thuế suất)'}`, value: r.vatTotal, kind: 'money' },
    { label: 'TỔNG THANH TOÁN', value: r.totalPayment, kind: 'money', strong: true },
    ...(snap.budget.budgetVnd ? [{ label: `Ngân sách dự kiến${snap.budget.overBudget ? ' – VƯỢT NGÂN SÁCH' : ''}`, value: snap.budget.budgetVnd, kind: 'money' as const }] : []),
  ];
  return {
    title: 'DỰ TOÁN NỘI BỘ', subtitle: `${snap.project.code} – ${snap.project.name} · Phiên bản R${rev.revisionNo}`,
    confidential: 'TÀI LIỆU BẢO MẬT – CHỈ LƯU HÀNH NỘI BỘ', orientation: 'landscape', company, logo,
    meta: [
      { label: 'Dự án', value: `${snap.project.code} – ${snap.project.name}` },
      ...(snap.project.customer ? [{ label: 'Khách hàng', value: snap.project.customer.name }] : []),
      { label: 'Phiên bản dự toán', value: `R${rev.revisionNo} lưu lúc ${vnDateTime(rev.createdAt)}${rev.note ? ` – ${rev.note}` : ''}` },
      { label: 'Tình trạng duyệt', value: rev.approval ?? 'Chưa duyệt nội bộ' },
      { label: 'BOQ', value: snap.boqRevisionNo ? `Phiên bản BOQ R${snap.boqRevisionNo}` : 'BOQ chưa lưu phiên bản' },
    ],
    intro: ['Đơn vị tiền: đồng (VND). Giá thành, giá bán chưa gồm thuế GTGT; VAT tính riêng theo từng thuế suất.'],
    tables: [
      { title: 'Chi tiết', columns, rows, labelKey: 'desc' },
      { title: 'Tổng hợp chi phí', columns: [c('item', 'Khoản mục', 60), c('basis', 'Cách tính', 34), c('amount', 'Thành tiền', 20, 'money')], rows: costRows, labelKey: 'item' },
      { title: 'Theo bộ môn', columns: finCols, rows: finRows(r.byDiscipline, (k) => discName.get(k) ?? k), labelKey: 'group' },
      { title: 'Theo loại chi phí', columns: finCols, rows: finRows(r.byItemType, (k) => BOQ_ITEM_TYPES[k as keyof typeof BOQ_ITEM_TYPES] ?? k), labelKey: 'group' },
      { title: 'Theo nhà cung cấp', columns: finCols, rows: finRows(r.bySupplier, (k) => k), labelKey: 'group' },
    ],
    totals,
    sections: [
      { heading: 'Công thức', lines: ['C = Chi phí trực tiếp + Chi phí gián tiếp + Dự phòng; S = C / (1 − M); P = S − C; Margin thực tế = P / S.', 'Đơn giá bán làm tròn đến đồng; thành tiền = số lượng × đơn giá.'] },
      ...(r.warnings.length ? [{ heading: 'Cảnh báo tại thời điểm lưu phiên bản', lines: r.warnings.map((w) => w.message) }] : []),
      ...(snap.settings.note ? [{ heading: 'Ghi chú', lines: [snap.settings.note] }] : []),
    ],
    signatures: [{ title: 'NGƯỜI LẬP' }, { title: 'NGƯỜI KIỂM TRA' }, { title: 'NGƯỜI DUYỆT' }],
    footer: EXPORT_FOOTER,
  };
}

function costBasis(x: { mode: string; rate: string | null; base: string | null; note: string | null }) {
  const b = x.base === 'DIRECT_TOTAL' ? 'tổng chi phí trực tiếp' : 'giá vốn BOQ';
  return [x.mode === 'RATE' ? `${fmtPct(x.rate)} × ${b}` : 'Số tiền', x.note].filter(Boolean).join(' – ');
}
function contingencyBasis(s: EstimateSnapshot['settings']) {
  if (s.contingencyMode === 'NONE') return 'Không tính';
  const base = s.contingencyMode === 'RATE' ? `${fmtPct(s.contingencyRate)} × ${s.contingencyBase === 'DIRECT_AND_INDIRECT' ? 'trực tiếp + gián tiếp' : 'chi phí trực tiếp'}` : 'Số tiền';
  return [base, s.contingencyNote].filter(Boolean).join(' – ');
}

// ───────── 11.4 Báo giá khách hàng (không giá vốn / lợi nhuận) ─────────
export interface QuotationSnapshot {
  code: string; title: string; status: string; revisionNo: number | null; quoteDate: string; validityDays: number | null;
  project: { code: string; name: string };
  recipientName: string | null; recipientAddress: string | null; attentionTo: string | null;
  terms: { paymentTerms: string | null; deliveryTerms: string | null; warrantyTerms: string | null; otherTerms: string | null };
  note: string | null;
  items: { disciplineName: string; categoryName: string; code: string; name: string; description: string | null; brand: string | null; model: string | null; origin: string | null; unitName: string | null; quantity: string; unitPrice: string; amount: string; taxCode: string | null }[];
  totals: { subtotal: string; discount: string; afterDiscount: string; vatTotal: string; totalPayment: string; vatByRate: { key: string; rate: string | null; vat: string }[] };
}

/** Chuyển bản khách hàng của một phiên bản dự toán thành các dòng báo giá (giữ đúng thứ tự trình bày). */
export function quotationItemsFrom(view: CustomerView) {
  const disc = new Map(view.disciplines.map((d) => [d.id, d.name]));
  const cat = new Map(view.categories.map((c) => [c.id, c.name]));
  return view.lines.map((l, i) => ({
    sortOrder: i + 1, disciplineName: disc.get(l.disciplineId ?? '') ?? 'Khác', categoryName: cat.get(l.categoryId) ?? '',
    code: l.code, name: l.name, description: l.description, brand: l.brand, model: l.model, origin: l.origin, unitName: l.unitName,
    quantity: l.quantity ?? '0', unitPrice: l.unitPrice ?? '0', amount: l.amount ?? '0', taxCode: l.taxCode, taxRate: l.taxRate,
  }));
}

export function buildQuotationDoc(q: QuotationSnapshot, company: CompanyHeader | null, logo: DocModel['logo']): DocModel {
  const columns: DocColumn[] = [
    { key: 'no', header: 'STT', width: 7, kind: 'center' },
    { key: 'desc', header: 'Hạng mục / Mô tả', width: 42 },
    { key: 'origin', header: 'Xuất xứ', width: 11 },
    { key: 'unit', header: 'ĐVT', width: 8, kind: 'center' },
    { key: 'qty', header: 'Số lượng', width: 10, kind: 'qty' },
    { key: 'price', header: 'Đơn giá', width: 15, kind: 'money' },
    { key: 'amount', header: 'Thành tiền', width: 17, kind: 'money' },
    { key: 'tax', header: 'Thuế', width: 10, kind: 'center' },
  ];
  // Nhóm theo tên bộ môn / nhóm theo thứ tự xuất hiện
  const disciplines: { id: string; name: string }[] = [];
  const categories: { id: string; code: string; name: string; disciplineId: string }[] = [];
  const items = q.items.map((it) => {
    let d = disciplines.find((x) => x.name === it.disciplineName);
    if (!d) disciplines.push((d = { id: `d${disciplines.length}`, name: it.disciplineName }));
    let c = categories.find((x) => x.disciplineId === d!.id && x.name === it.categoryName);
    if (!c) categories.push((c = { id: `c${categories.length}`, code: '', name: it.categoryName, disciplineId: d.id }));
    return { ...it, categoryId: c.id, disciplineId: d.id };
  });
  const sum = (pred: (x: (typeof items)[number]) => boolean) => ({ amount: String(items.filter(pred).reduce((a, x) => a + BigInt(x.amount), 0n)) });
  const rows = groupedRows({ disciplines, categories }, items, 'desc', (l, no) => ({
    no: String(no), desc: describe(l), origin: l.origin, unit: l.unitName, qty: l.quantity, price: l.unitPrice, amount: l.amount, tax: l.taxCode,
  }), { discipline: (id) => sum((x) => x.disciplineId === id), category: (id) => sum((x) => x.categoryId === id) });
  const t = q.totals;
  const totals: DocTotal[] = [
    { label: 'Cộng', value: t.subtotal, kind: 'money' },
    ...(t.discount !== '0' ? [{ label: 'Chiết khấu / giảm giá', value: `-${t.discount}`, kind: 'money' as const }, { label: 'Giá trị sau chiết khấu', value: t.afterDiscount, kind: 'money' as const }] : []),
    ...t.vatByRate.map((v) => ({ label: `Thuế ${v.key}${v.rate !== null ? ` (${fmtPct(v.rate)})` : ''}`, value: v.vat, kind: 'money' as const })),
    { label: 'TỔNG THANH TOÁN', value: t.totalPayment, kind: 'money', strong: true },
  ];
  const terms = [
    ['Hiệu lực báo giá', q.validityDays ? `${q.validityDays} ngày kể từ ngày báo giá` : null],
    ['Điều kiện thanh toán', q.terms.paymentTerms], ['Giao hàng / tiến độ', q.terms.deliveryTerms],
    ['Bảo hành', q.terms.warrantyTerms], ['Điều khoản khác', q.terms.otherTerms],
  ].filter((x): x is [string, string] => !!x[1]).map(([k, v]) => `${k}: ${v}`);
  return {
    title: 'BÁO GIÁ', subtitle: q.title, draftMark: q.status === 'ISSUED' ? undefined : 'BẢN NHÁP – CHƯA PHÁT HÀNH',
    orientation: 'portrait', company, logo,
    meta: [
      { label: 'Số báo giá', value: `${q.code}${q.revisionNo ? ` – lần phát hành ${q.revisionNo}` : ''}` },
      { label: 'Ngày', value: vnDate(q.quoteDate) },
      ...(q.recipientName ? [{ label: 'Kính gửi', value: q.recipientName }] : []),
      ...(q.attentionTo ? [{ label: 'Người nhận', value: q.attentionTo }] : []),
      ...(q.recipientAddress ? [{ label: 'Địa chỉ', value: q.recipientAddress }] : []),
      { label: 'Dự án', value: q.project.name },
    ],
    intro: [
      `${company?.name ?? 'Chúng tôi'} trân trọng cảm ơn Quý khách đã quan tâm và xin gửi báo giá như sau.`,
      'Đơn vị tiền: đồng (VND). Đơn giá, thành tiền chưa gồm thuế GTGT; thuế GTGT tính riêng theo từng thuế suất.',
    ],
    tables: [{ title: 'Báo giá', columns, rows, labelKey: 'desc' }],
    totals, amountInWords: `Bằng chữ: ${vndInWords(t.totalPayment)}.`,
    sections: [
      ...(terms.length ? [{ heading: 'Điều khoản thương mại', lines: terms }] : []),
      ...(company?.bankAccount ? [{ heading: 'Thông tin thanh toán', lines: [
        `Đơn vị thụ hưởng: ${company.name}`, `Số tài khoản: ${company.bankAccount}${company.bankName ? ` – ${company.bankName}` : ''}`,
      ] }] : []),
      ...(q.note ? [{ heading: 'Ghi chú', lines: [q.note] }] : []),
    ],
    closing: ['Rất mong nhận được sự hợp tác của Quý khách.'],
    signatures: [{ title: 'ĐẠI DIỆN CÔNG TY', subtitle: company?.representativeTitle ? company.representativeTitle.toUpperCase() : null, name: company?.representative ?? null }],
    footer: EXPORT_FOOTER,
  };
}
