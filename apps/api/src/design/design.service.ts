import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, type ExportFormat } from '@prisma/client';
import {
  AI_ORIGINS, boqItemSchema, designContentSchema, normalizeDesignDraft, withElectricalCheck,
  type DesignAiDraftInput, type DesignContent, type DesignDecisionInput, type DesignRevisionInput, type DesignToBoqInput,
} from '@sati/shared-types';
import { AiAssistantService, checkOrigin } from '../ai/ai-assistant.service';
import { extractJson } from '../ai/adapters';
import { AuditService } from '../audit/audit.service';
import { BoqService } from '../boq/boq.service';
import { nextSequence } from '../common/code-sequence';
import { CurrentUserService } from '../common/current-user.service';
import { CompanyService } from '../exports/company.service';
import { buildConstructionPlanDoc, buildTechnicalProposalDoc, type DesignDocOption } from '../exports/design-builders';
import { ExportsService } from '../exports/exports.service';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
type Discipline = { id: string; code: string; name: string };

export const EMPTY_DESIGN: DesignContent = designContentSchema.parse({});

/** Áp quy tắc nguồn cho nội dung AI: “Lấy từ hồ sơ” khi không gửi hồ sơ → “Chưa xác minh”. */
export function applyOrigins(c: DesignContent, hasDocs: boolean): DesignContent {
  const pts = (k: 'requirements' | 'solution' | 'standards' | 'constructionSteps' | 'risks' | 'engineeringChecks') => c[k].map((p) => checkOrigin(p, hasDocs));
  return {
    ...c,
    requirements: pts('requirements'), solution: pts('solution'), standards: pts('standards'), constructionSteps: pts('constructionSteps'), risks: pts('risks'), engineeringChecks: pts('engineeringChecks'),
    items: c.items.map((i) => checkOrigin(i, hasDocs)), schedule: c.schedule.map((s) => checkOrigin(s, hasDocs)),
  };
}

/**
 * Phương án thiết kế (Module 05). AI chỉ soạn NHÁP khi người dùng bấm; người thật duyệt (ghi tên);
 * mỗi lần sửa là một phiên bản mới (không ghi đè); chỉ phương án đã duyệt mới được chuyển sang BOQ – có xác nhận khối lượng và cơ sở.
 */
@Injectable()
export class DesignService {
  constructor(
    private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly currentUser: CurrentUserService,
    private readonly assistant: AiAssistantService, private readonly boq: BoqService,
    private readonly exportsSvc: ExportsService, private readonly company: CompanyService,
  ) {}

  async list(projectId: string) {
    await this.assertProject(projectId);
    return this.prisma.designOption.findMany({
      where: { projectId, deletedAt: null },
      include: { discipline: { select: { id: true, code: true, name: true } } },
      orderBy: { code: 'asc' },
    });
  }

  async get(projectId: string, id: string) {
    const o = await this.prisma.designOption.findFirst({
      where: { id, projectId, deletedAt: null },
      include: {
        discipline: { select: { id: true, code: true, name: true } },
        revisions: { orderBy: { revisionNo: 'desc' } },
        approvals: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!o) throw new NotFoundException('Không tìm thấy phương án');
    return o;
  }

  /** Tạo phương án trống do người dùng nhập. */
  async create(projectId: string, input: { disciplineId: string; title: string }) {
    await this.assertProject(projectId);
    const d = await this.discipline(input.disciplineId);
    const userId = await this.currentUser.getId();
    const content = withElectricalCheck(EMPTY_DESIGN, d);
    const o = await this.prisma.$transaction((tx) => this.insertOption(tx, projectId, d.id, input.title, 'PENDING_REVIEW', { content, source: 'USER', note: 'Tạo phương án', attachments: [] }, userId));
    return this.get(projectId, o.id);
  }

  /** AI soạn nháp – chỉ chạy khi người dùng bấm; tài liệu mật cần xác nhận trước khi gửi AI bên ngoài. */
  async aiDraft(projectId: string, input: DesignAiDraftInput) {
    await this.assertProject(projectId);
    const d = await this.discipline(input.disciplineId);
    const { result, attachments, hasDocs } = await this.assistant.runOnce({
      projectId, task: 'DESIGN', content: `Tên phương án: ${input.title}\nYêu cầu của người dùng:\n${input.instructions}`,
      extraContext: `BỘ MÔN CẦN SOẠN PHƯƠNG ÁN: ${d.code} = ${d.name}`,
      attachments: input.attachments, confirmConfidential: input.confirmConfidential, auditEntity: { type: 'project', id: projectId },
    });
    let raw: unknown = null;
    try { raw = extractJson(result.text); } catch { raw = null; }
    const n = normalizeDesignDraft(raw);
    if (!n) throw new UnprocessableEntityException({ code: 'AI_BAD_FORMAT', message: 'AI trả về sai định dạng – không tạo phương án. Thử lại, đổi mô hình hoặc nhập thủ công.', usageLogId: result.usageLogId });
    const content = withElectricalCheck(applyOrigins(n.content, hasDocs), d);
    const userId = await this.currentUser.getId();
    const notes = [n.rejected ? `Bỏ ${n.rejected} phần tử sai cấu trúc` : null, n.quantityDropped ? `Bỏ khối lượng của ${n.quantityDropped} hạng mục vì không có cơ sở` : null].filter(Boolean).join('; ');
    const o = await this.prisma.$transaction((tx) => this.insertOption(tx, projectId, d.id, input.title, 'AI_DRAFT', {
      content, source: 'AI', note: notes || 'AI soạn nháp', attachments, providerCode: result.providerCode, modelId: result.modelId, usageLogId: result.usageLogId,
    }, userId));
    return { option: await this.get(projectId, o.id), rejected: n.rejected, quantityDropped: n.quantityDropped, warnings: result.warnings, isFallback: result.isFallback };
  }

  /** Người dùng sửa nội dung → phiên bản mới; phương án đã duyệt/không duyệt quay về “Chờ duyệt”. */
  async revise(projectId: string, id: string, input: DesignRevisionInput) {
    const o = await this.get(projectId, id);
    const userId = await this.currentUser.getId();
    const content = withElectricalCheck(input.content, o.discipline);
    const next = o.currentRevisionNo + 1;
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, o.id, input.expectedVersion, { currentRevisionNo: next, status: 'PENDING_REVIEW' });
      await tx.designRevision.create({ data: { optionId: o.id, revisionNo: next, content: content as unknown as Prisma.InputJsonValue, source: 'USER', note: input.note ?? null, createdBy: userId } });
      await this.audit.log({ entityType: 'design_option', entityId: o.id, action: 'REVISE', before: { revisionNo: o.currentRevisionNo, status: o.status }, after: { revisionNo: next, status: 'PENDING_REVIEW' }, userId }, tx);
    });
    return this.get(projectId, id);
  }

  /** Người dùng đã xem bản nháp AI và gửi duyệt (không đổi nội dung). */
  async submit(projectId: string, id: string, expectedVersion: number) {
    const o = await this.get(projectId, id);
    if (o.status !== 'AI_DRAFT' && o.status !== 'REJECTED') throw new BadRequestException('Chỉ gửi duyệt bản nháp AI hoặc phương án bị trả lại');
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, o.id, expectedVersion, { status: 'PENDING_REVIEW' });
      await tx.designApproval.create({ data: { optionId: o.id, revisionNo: o.currentRevisionNo, action: 'SUBMIT', userId } });
      await this.audit.log({ entityType: 'design_option', entityId: o.id, action: 'SUBMIT', before: { status: o.status }, after: { status: 'PENDING_REVIEW', revisionNo: o.currentRevisionNo }, userId }, tx);
    });
    return this.get(projectId, id);
  }

  /** Duyệt / không duyệt – người thật, ghi tên; chỉ quyết định cho phiên bản mới nhất đang chờ duyệt. */
  async decide(projectId: string, id: string, input: DesignDecisionInput) {
    const o = await this.get(projectId, id);
    if (o.status !== 'PENDING_REVIEW') throw new BadRequestException(o.status === 'AI_DRAFT' ? 'Bản nháp AI phải được người dùng xem và gửi duyệt trước' : 'Phương án không ở trạng thái chờ duyệt');
    const userId = await this.currentUser.getId();
    const approve = input.decision === 'APPROVE';
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, o.id, input.expectedVersion, approve ? { status: 'APPROVED', approvedRevisionNo: o.currentRevisionNo } : { status: 'REJECTED' });
      await tx.designApproval.create({ data: { optionId: o.id, revisionNo: o.currentRevisionNo, action: input.decision, approverName: input.approverName, note: input.note ?? null, userId } });
      await this.audit.log({ entityType: 'design_option', entityId: o.id, action: input.decision, before: { status: o.status }, after: { status: approve ? 'APPROVED' : 'REJECTED', revisionNo: o.currentRevisionNo, approverName: input.approverName, note: input.note ?? null }, userId }, tx);
    });
    return this.get(projectId, id);
  }

  /** Chuyển hạng mục của phiên bản đã duyệt sang BOQ: 1 giao dịch, nguồn DESIGN, không có giá vốn, khối lượng chỉ khi có cơ sở. */
  async toBoq(projectId: string, id: string, input: DesignToBoqInput) {
    const o = await this.get(projectId, id);
    if (o.status !== 'APPROVED' || o.approvedRevisionNo !== o.currentRevisionNo) throw new BadRequestException('Chỉ chuyển sang BOQ phương án đã duyệt (phiên bản mới nhất)');
    if (o.transferredRevisionNo === o.currentRevisionNo) throw new ConflictException(`Phiên bản R${o.currentRevisionNo} đã được chuyển sang BOQ`);
    if (o.version !== input.expectedVersion) throw new ConflictException('Phương án đã thay đổi – tải lại trước khi chuyển');
    const cat = await this.prisma.boqCategory.findFirst({ where: { id: input.categoryId, deletedAt: null, sheet: { projectId } }, select: { disciplineId: true, name: true } });
    if (!cat) throw new BadRequestException('Nhóm không thuộc BOQ của dự án');
    if (cat.disciplineId !== o.disciplineId) throw new BadRequestException(`Nhóm “${cat.name}” không thuộc bộ môn ${o.discipline.name}`);
    const rev = o.revisions.find((r) => r.revisionNo === o.currentRevisionNo)!;
    const content = rev.content as unknown as DesignContent;
    const seen = new Set<number>();
    const inputs = input.items.map((sel) => {
      if (seen.has(sel.index)) throw new BadRequestException(`Hạng mục #${sel.index + 1} bị chọn trùng`);
      seen.add(sel.index);
      const it = content.items[sel.index];
      if (!it) throw new BadRequestException(`Không có hạng mục #${sel.index + 1} trong phương án`);
      const item = boqItemSchema.parse({
        categoryId: input.categoryId, itemType: it.itemType, name: it.name, description: it.spec, unitName: it.unit,
        formulaType: 'MANUAL', formulaParams: sel.quantity ? { quantity: sel.quantity } : {}, costSource: 'NONE',
        note: sel.quantity ? `Cơ sở khối lượng: ${sel.quantityBasis}` : 'Chưa có khối lượng – cần bóc tách/khảo sát',
      });
      const note = [`Phương án ${o.code} R${rev.revisionNo}`, `Nguồn: ${AI_ORIGINS[it.origin] ?? it.origin}${it.source ? ` (${it.source})` : ''}`, sel.quantity ? `Cơ sở khối lượng: ${sel.quantityBasis}` : null].filter(Boolean).join('; ');
      return { input: item, note };
    });
    const items = await this.boq.createItemsBatch(projectId, inputs, {
      sourceType: 'DESIGN', method: 'Phương án thiết kế đã duyệt – người dùng chuyển', reference: `Phương án ${o.code} R${rev.revisionNo}`, note: null,
      afterCreate: async (tx, itemIds, userId) => {
        const r = await tx.designOption.updateMany({
          where: { id: o.id, version: input.expectedVersion, status: 'APPROVED', approvedRevisionNo: rev.revisionNo, OR: [{ transferredRevisionNo: null }, { transferredRevisionNo: { not: rev.revisionNo } }] },
          data: { transferredRevisionNo: rev.revisionNo, version: { increment: 1 } },
        });
        if (r.count !== 1) throw new ConflictException('Phương án đã thay đổi hoặc đã được chuyển – tải lại');
        await tx.designApproval.create({ data: { optionId: o.id, revisionNo: rev.revisionNo, action: 'TRANSFER_BOQ', note: `${itemIds.length} dòng BOQ`, userId } });
        await this.audit.log({ entityType: 'design_option', entityId: o.id, action: 'TRANSFER_BOQ', after: { revisionNo: rev.revisionNo, categoryId: input.categoryId, items: input.items, boqItemIds: itemIds }, userId }, tx);
      },
    });
    return { option: await this.get(projectId, id), items };
  }

  async remove(projectId: string, id: string, confirm: boolean) {
    if (!confirm) throw new BadRequestException('Cần xác nhận trước khi xóa phương án');
    const o = await this.get(projectId, id);
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await tx.designOption.update({ where: { id: o.id }, data: { deletedAt: new Date(), version: { increment: 1 } } });
      await this.audit.log({ entityType: 'design_option', entityId: o.id, action: 'DELETE', before: { code: o.code, status: o.status }, userId }, tx);
    });
    return { id, deleted: true };
  }

  // ───────── Xuất hồ sơ 11.1 / 11.5 ─────────
  async exportTechnicalProposal(projectId: string, id: string, format: ExportFormat, revisionNo?: number) {
    const o = await this.get(projectId, id);
    const no = revisionNo ?? o.currentRevisionNo;
    const rev = o.revisions.find((r) => r.revisionNo === no);
    if (!rev) throw new NotFoundException(`Không có phiên bản R${no}`);
    const project = await this.projectInfo(projectId);
    const { company, logo } = await this.company.header();
    const m = buildTechnicalProposalDoc(project, this.docOption(o, rev), company, logo, new Date());
    return this.exportsSvc.save(m, format, { projectId, docType: 'TECHNICAL_PROPOSAL', refId: o.id, refRevisionNo: rev.revisionNo, baseName: `ThuyetMinhKyThuat_${project.code}_${o.code}_R${rev.revisionNo}` });
  }

  async exportConstructionPlan(projectId: string, format: ExportFormat) {
    const project = await this.projectInfo(projectId);
    const list = await this.prisma.designOption.findMany({ where: { projectId, deletedAt: null, status: 'APPROVED' }, orderBy: { code: 'asc' }, select: { id: true } });
    if (!list.length) throw new BadRequestException('Chưa có phương án thiết kế nào được duyệt – không lập được kế hoạch thi công');
    const opts: DesignDocOption[] = [];
    for (const { id } of list) {
      const o = await this.get(projectId, id);
      opts.push(this.docOption(o, o.revisions.find((r) => r.revisionNo === o.approvedRevisionNo)!));
    }
    const { company, logo } = await this.company.header();
    const m = buildConstructionPlanDoc(project, opts, company, logo, new Date());
    return this.exportsSvc.save(m, format, { projectId, docType: 'CONSTRUCTION_PLAN', refId: projectId, baseName: `KeHoachThiCong_${project.code}` });
  }

  private docOption(o: Awaited<ReturnType<DesignService['get']>>, rev: { revisionNo: number; createdAt: Date; content: Prisma.JsonValue }): DesignDocOption {
    const approved = o.status === 'APPROVED' && o.approvedRevisionNo === rev.revisionNo;
    const a = o.approvals.find((x) => x.action === 'APPROVE' && x.revisionNo === rev.revisionNo);
    return {
      code: o.code, title: o.title, status: o.status, discipline: o.discipline, revisionNo: rev.revisionNo, revisionAt: rev.createdAt,
      content: designContentSchema.parse(rev.content), approved, approval: a ? { approverName: a.approverName, at: a.createdAt } : null,
    };
  }

  // ───────── Nội bộ ─────────
  private async insertOption(
    tx: Tx, projectId: string, disciplineId: string, title: string, status: 'AI_DRAFT' | 'PENDING_REVIEW',
    rev: { content: DesignContent; source: 'AI' | 'USER'; note: string; attachments: unknown[]; providerCode?: string; modelId?: string; usageLogId?: string }, userId: string | null,
  ) {
    const seq = await nextSequence(tx, `design:${projectId}`);
    const o = await tx.designOption.create({ data: { projectId, disciplineId, code: `PA-${String(seq).padStart(2, '0')}`, title, status, createdBy: userId } });
    await tx.designRevision.create({
      data: {
        optionId: o.id, revisionNo: 1, content: rev.content as unknown as Prisma.InputJsonValue, source: rev.source, note: rev.note.slice(0, 1000),
        attachments: rev.attachments as Prisma.InputJsonValue, providerCode: (rev.providerCode as never) ?? null, modelId: rev.modelId ?? null, usageLogId: rev.usageLogId ?? null, createdBy: userId,
      },
    });
    await this.audit.log({ entityType: 'design_option', entityId: o.id, action: rev.source === 'AI' ? 'AI_DRAFT' : 'CREATE', after: { code: o.code, title, disciplineId, status, modelId: rev.modelId ?? null }, userId }, tx);
    return o;
  }

  /** Khóa lạc quan: chỉ cập nhật khi version khớp. */
  private async bump(tx: Tx, id: string, expectedVersion: number, data: Prisma.DesignOptionUpdateManyMutationInput) {
    const r = await tx.designOption.updateMany({ where: { id, version: expectedVersion, deletedAt: null }, data: { ...data, version: { increment: 1 } } });
    if (r.count !== 1) throw new ConflictException('Phương án đã được người khác thay đổi – tải lại trước khi lưu');
  }

  private async discipline(id: string): Promise<Discipline> {
    const d = await this.prisma.discipline.findFirst({ where: { id, isActive: true }, select: { id: true, code: true, name: true } });
    if (!d) throw new BadRequestException('Bộ môn không hợp lệ');
    return d;
  }

  private async projectInfo(projectId: string) {
    const p = await this.prisma.project.findFirst({ where: { id: projectId, deletedAt: null }, select: { code: true, name: true, customer: { select: { name: true } } } });
    if (!p) throw new NotFoundException('Không tìm thấy dự án');
    return { code: p.code, name: p.name, customerName: p.customer?.name ?? null };
  }

  private async assertProject(projectId: string) {
    await this.projectInfo(projectId);
  }
}
