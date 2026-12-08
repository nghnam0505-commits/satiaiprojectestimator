import { designContentSchema, withElectricalCheck } from '@sati/shared-types';
import { buildConstructionPlanDoc, buildTechnicalProposalDoc, type DesignDocOption } from './design-builders';
import { docText } from './doc-model';
import { renderDocx } from './render-docx';
import { renderPdf } from './render-pdf';
import { renderXlsx } from './render-xlsx';

const project = { code: 'DA-2026-0001', name: 'Văn phòng (MẪU)', customerName: 'Khách hàng MẪU' };
const content = withElectricalCheck(designContentSchema.parse({
  summary: 'Cấp điện và mạng cho văn phòng',
  solution: [{ text: 'Tủ điện tầng, CB nhánh', origin: 'INFERRED', source: null }],
  items: [{ name: 'Cáp CV 4mm²', spec: 'Ruột đồng', itemType: 'MATERIAL', unit: 'm', quantity: '300', quantityBasis: 'Bóc bản vẽ E-01', origin: 'USER_INPUT', source: null }],
  schedule: [{ phase: 'Đi dây', durationDays: 4, origin: 'INFERRED' }, { phase: 'Đấu nối', durationDays: null, origin: 'INFERRED' }],
  risks: [{ text: 'Cắt điện ảnh hưởng vận hành', origin: 'INFERRED', source: null }],
}), { code: 'ELECTRICAL', name: 'Hệ thống điện' });
const opt = (approved: boolean): DesignDocOption => ({
  code: 'PA-01', title: 'Cấp điện', status: approved ? 'APPROVED' : 'PENDING_REVIEW', discipline: { name: 'Hệ thống điện' }, revisionNo: 2, revisionAt: new Date('2026-12-07T03:00:00Z'),
  content, approved, approval: approved ? { approverName: 'Trưởng phòng KT', at: new Date('2026-12-07T04:00:00Z') } : null,
});

describe('11.1 Thuyết minh kỹ thuật / 11.5 Kế hoạch thi công', () => {
  it('không có giá; ghi nguồn; nội dung điện có dòng kỹ sư kiểm tra', () => {
    const t = docText(buildTechnicalProposalDoc(project, opt(true), null, null, new Date()));
    expect(t).not.toMatch(/giá vốn|đơn giá|thành tiền|lợi nhuận|VND/i);
    expect(t).toContain('Bóc bản vẽ E-01');
    expect(t).toContain('[AI suy luận]');
    expect(t).toMatch(/Kỹ sư điện phải tính toán và kiểm tra/);
    expect(t).toContain('Đã duyệt bởi Trưởng phòng KT');
  });
  it('chưa duyệt → dấu BẢN NHÁP, ô người duyệt để trống', () => {
    const m = buildTechnicalProposalDoc(project, opt(false), null, null, new Date());
    expect(m.draftMark).toMatch(/BẢN NHÁP/);
    expect(m.signatures[2].name).toBeNull();
    expect(buildTechnicalProposalDoc(project, opt(true), null, null, new Date()).draftMark).toBeUndefined();
  });
  it('kế hoạch: giai đoạn chưa có thời gian ghi “Chưa xác định”', () => {
    const m = buildConstructionPlanDoc(project, [opt(true)], null, null, new Date());
    const rows = m.tables[0].rows.filter((r) => r.type === 'item').map((r) => r.values!.days);
    expect(rows).toEqual(['4', 'Chưa xác định']);
    expect(docText(m)).not.toMatch(/giá vốn|đơn giá|thành tiền/i);
  });
  it('xuất được cả 3 định dạng, kể cả phương án chưa có hạng mục', async () => {
    const empty = { ...opt(false), content: designContentSchema.parse({}) };
    for (const m of [buildTechnicalProposalDoc(project, empty, null, null, new Date()), buildConstructionPlanDoc(project, [opt(true)], null, null, new Date())]) {
      expect((await renderXlsx(m)).length).toBeGreaterThan(1000);
      expect((await renderDocx(m)).length).toBeGreaterThan(1000);
      expect((await renderPdf(m)).length).toBeGreaterThan(1000);
    }
  });
});
