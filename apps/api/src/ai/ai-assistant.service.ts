import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AI_ANALYSIS_SECTIONS, AI_ORIGINS, AI_TASKS, aiAnalysisSchema, aiBoqItemSchema, aiBoqSuggestionSchema, boqItemSchema,
  type AiAnalysis, type AiBoqItem, type AiPoint, type AiSendInput, type AiSuggestionAccept,
} from '@sati/shared-types';
import { readFile } from 'node:fs/promises';
import { AuditService } from '../audit/audit.service';
import { BoqService } from '../boq/boq.service';
import { CurrentUserService } from '../common/current-user.service';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { extractJson, type AiPart } from './adapters';
import { AiConfigService } from './ai-config.service';
import { AiGatewayService } from './ai-gateway.service';

/** Giới hạn ngữ cảnh gửi AI – tránh gửi cả bộ hồ sơ lớn ngoài ý muốn */
export const AI_LIMITS = { maxTextChars: 60_000, maxImagePagesPerDoc: 5, defaultImagePages: 3, historyMessages: 10, historyChars: 4000 };
const IMAGE_EXT: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

interface AttachmentMeta { documentId: string; versionNo: number; fileName: string; title: string; mode: 'TEXT' | 'IMAGE' | 'OCR'; pages: number[]; isConfidential: boolean; notes: string[] }

/** EXTRACTED (lấy từ hồ sơ) chỉ hợp lệ khi có hồ sơ đính kèm – nếu không, hạ xuống “Chưa xác minh”. */
export function checkOrigin<T extends { origin: AiPoint['origin'] }>(p: T, hasDocs: boolean): T {
  return p.origin === 'EXTRACTED' && !hasDocs ? { ...p, origin: 'UNVERIFIED' } : p;
}

export function normalizeAnalysis(raw: unknown, hasDocs: boolean): AiAnalysis | null {
  const r = aiAnalysisSchema.safeParse(raw);
  if (!r.success) return null;
  const out = {} as AiAnalysis;
  for (const k of Object.keys(AI_ANALYSIS_SECTIONS) as (keyof AiAnalysis)[]) out[k] = r.data[k].map((p) => checkOrigin(p, hasDocs));
  return Object.values(out).some((s) => s.length) ? out : null;
}

/** Hạng mục BOQ AI đề xuất: bỏ dòng sai cấu trúc; khối lượng không có cơ sở → bỏ khối lượng. Không có trường giá nào được giữ. */
export function normalizeBoqItems(raw: unknown, hasDocs: boolean): { items: (AiBoqItem & { quantityDropped: boolean })[]; notes: AiPoint[]; rejected: number } | null {
  const r = aiBoqSuggestionSchema.safeParse(raw);
  if (!r.success) return null;
  const items: (AiBoqItem & { quantityDropped: boolean })[] = [];
  let rejected = 0;
  for (const it of r.data.items) {
    const p = aiBoqItemSchema.safeParse(it);
    if (!p.success) { rejected++; continue; }
    const v = checkOrigin(p.data, hasDocs);
    const dropped = v.quantity !== null && !v.quantityBasis;
    items.push({ ...v, quantity: dropped ? null : v.quantity, quantityDropped: dropped });
  }
  return { items, notes: r.data.notes.map((p) => checkOrigin(p, hasDocs)), rejected };
}

function analysisText(a: AiAnalysis): string {
  return (Object.keys(AI_ANALYSIS_SECTIONS) as (keyof AiAnalysis)[])
    .filter((k) => a[k].length)
    .map((k) => `${AI_ANALYSIS_SECTIONS[k]}:\n${a[k].map((p) => `- ${p.text} [${AI_ORIGINS[p.origin]}${p.source ? ` – ${p.source}` : ''}]`).join('\n')}`)
    .join('\n\n');
}

/** Trợ lý AI theo dự án (Module 03/04): hội thoại, phân tích hồ sơ, đề xuất BOQ chờ duyệt. */
@Injectable()
export class AiAssistantService {
  constructor(
    private readonly prisma: PrismaService, private readonly gateway: AiGatewayService, private readonly config: AiConfigService,
    private readonly documents: DocumentsService, private readonly boq: BoqService,
    private readonly audit: AuditService, private readonly currentUser: CurrentUserService,
  ) {}

  // ───────── Hội thoại ─────────
  async listConversations(projectId: string) {
    await this.assertProject(projectId);
    return this.prisma.aiConversation.findMany({
      where: { projectId, deletedAt: null }, orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { messages: true } } },
    });
  }

  async createConversation(input: { projectId: string; title: string }) {
    await this.assertProject(input.projectId);
    const userId = await this.currentUser.getId();
    return this.prisma.aiConversation.create({ data: { projectId: input.projectId, title: input.title, createdBy: userId } });
  }

  async getConversation(id: string) {
    const c = await this.prisma.aiConversation.findFirst({
      where: { id, deletedAt: null },
      include: { messages: { orderBy: { createdAt: 'asc' } }, suggestions: { orderBy: { createdAt: 'asc' } }, project: { select: { id: true, code: true, name: true } } },
    });
    if (!c) throw new NotFoundException('Không tìm thấy hội thoại');
    return c;
  }

  async deleteConversation(id: string, confirm: boolean) {
    if (!confirm) throw new BadRequestException('Cần xác nhận trước khi xóa hội thoại (confirm=true)');
    const c = await this.getConversation(id);
    const userId = await this.currentUser.getId();
    await this.prisma.aiConversation.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ entityType: 'ai_conversation', entityId: id, action: 'SOFT_DELETE', before: { title: c.title, messages: c.messages.length }, userId });
    return { id, deleted: true };
  }

  // ───────── Gửi tin nhắn (chỉ khi người dùng bấm gửi) ─────────
  async send(conversationId: string, input: AiSendInput) {
    const conv = await this.getConversation(conversationId);
    const projectId = conv.projectId;
    const userId = await this.currentUser.getId();

    const { metas, parts, needsVision } = await this.buildAttachments(projectId, input.attachments);
    const hasDocs = metas.length > 0;

    // Cảnh báo tài liệu mật trước khi gửi ra AI bên ngoài
    const confidential = metas.filter((m) => m.isConfidential);
    if (confidential.length) {
      const external = await this.gateway.externalProviders(needsVision);
      if (external.length && !input.confirmConfidential) {
        throw new ConflictException({
          code: 'CONFIDENTIAL_CONFIRM_REQUIRED',
          message: `Tài liệu mật (${confidential.map((m) => m.title).join(', ')}) sẽ được gửi tới dịch vụ AI bên ngoài (${external.join(', ')}). Xác nhận để tiếp tục.`,
          documents: confidential.map((m) => ({ documentId: m.documentId, title: m.title })), providers: external,
        });
      }
      if (external.length) {
        await this.audit.log({ entityType: 'ai_conversation', entityId: conversationId, action: 'AI_SEND_CONFIDENTIAL', after: { documents: confidential.map((m) => m.documentId), providers: external }, userId });
      }
    }

    const attachmentsJson = metas.map(({ documentId, versionNo, fileName, mode, pages, notes }) => ({ documentId, versionNo, fileName, mode, pages, notes })) as unknown as Prisma.InputJsonValue;
    const userMsg = await this.prisma.aiMessage.create({
      data: { conversationId, role: 'USER', task: input.task, content: input.content, attachments: attachmentsJson, createdBy: userId },
    });

    const system = `${await this.config.prompt(input.task)}\n\n${await this.projectContext(projectId, input.task)}`;
    const history = conv.messages
      .filter((m) => m.status === 'OK')
      .slice(-AI_LIMITS.historyMessages)
      .map((m) => ({ role: (m.role === 'USER' ? 'user' : 'assistant') as 'user' | 'assistant', parts: [{ type: 'text' as const, text: m.content.slice(0, AI_LIMITS.historyChars) }] }));
    const taskHint = input.task === 'CHAT' ? '' : `\n\n[Nhiệm vụ: ${AI_TASKS[input.task]} – trả về đúng định dạng JSON đã quy định]`;
    const request = {
      system,
      messages: [...history, { role: 'user' as const, parts: [{ type: 'text' as const, text: input.content + taskHint }, ...parts] }],
      json: input.task !== 'CHAT', maxTokens: input.task === 'CHAT' ? 2048 : 8192, temperature: 0.2,
    };

    let result;
    try {
      result = await this.gateway.call({ task: input.task, projectId, conversationId, userId, needsVision, request });
    } catch (e) {
      const msg = e instanceof ServiceUnavailableException || e instanceof BadRequestException ? ((e.getResponse() as { message?: string }).message ?? e.message) : (e as Error).message;
      const errMsg = await this.prisma.aiMessage.create({
        data: { conversationId, role: 'ASSISTANT', task: input.task, content: 'Không nhận được phản hồi từ AI.', status: 'ERROR', errorMessage: String(msg).slice(0, 1000), createdBy: userId },
      });
      await this.touch(conversationId);
      return { userMessage: userMsg, assistantMessage: errMsg, suggestions: [], attempts: (e as { getResponse?: () => { attempts?: unknown } }).getResponse?.().attempts ?? [], warnings: [] };
    }

    let content = result.text;
    let parsed: Prisma.InputJsonValue | undefined;
    let status = 'OK';
    let errorMessage: string | null = null;
    let boqItems: NonNullable<ReturnType<typeof normalizeBoqItems>>['items'] = [];
    if (input.task !== 'CHAT') {
      let raw: unknown = null;
      try { raw = extractJson(result.text); } catch { raw = null; }
      if (input.task === 'ANALYZE') {
        const a = raw === null ? null : normalizeAnalysis(raw, hasDocs);
        if (a) { parsed = a as unknown as Prisma.InputJsonValue; content = analysisText(a); } else { status = 'PARSE_ERROR'; errorMessage = 'AI không trả về đúng cấu trúc phân tích – hiển thị nguyên văn, chưa lưu thành kết quả có cấu trúc'; }
      } else {
        const b = raw === null ? null : normalizeBoqItems(raw, hasDocs);
        if (b && b.items.length) {
          boqItems = b.items;
          parsed = { notes: b.notes, rejected: b.rejected, count: b.items.length } as unknown as Prisma.InputJsonValue;
          content = `Đề xuất ${b.items.length} hạng mục BOQ (chờ duyệt).${b.rejected ? ` Bỏ ${b.rejected} dòng sai cấu trúc.` : ''}${b.notes.length ? `\nLưu ý:\n${b.notes.map((n) => `- ${n.text}`).join('\n')}` : ''}`;
        } else { status = 'PARSE_ERROR'; errorMessage = 'AI không trả về danh sách hạng mục đúng cấu trúc – không tạo đề xuất nào'; }
      }
    }

    const { assistantMessage, suggestions } = await this.prisma.$transaction(async (tx) => {
      const assistantMessage = await tx.aiMessage.create({
        data: {
          conversationId, role: 'ASSISTANT', task: input.task, content, result: parsed, providerCode: result.providerCode, modelId: result.modelId,
          usageLogId: result.usageLogId, status, errorMessage, createdBy: userId,
        },
      });
      const suggestions = [];
      for (const it of boqItems) {
        suggestions.push(await tx.aiSuggestion.create({
          data: { projectId, conversationId, messageId: assistantMessage.id, kind: 'BOQ_ITEM', status: 'PENDING', payload: it as unknown as Prisma.InputJsonValue },
        }));
      }
      return { assistantMessage, suggestions };
    });
    await this.touch(conversationId);
    return { userMessage: userMsg, assistantMessage, suggestions, attempts: result.attempts, warnings: result.warnings };
  }

  /**
   * Gọi AI một lần (không qua hội thoại) – dùng cho AI soạn nháp phương án thiết kế.
   * Cùng quy tắc: chỉ khi người dùng bấm, tài liệu mật cần xác nhận, ghi nhật ký gọi AI.
   */
  async runOnce(opts: { projectId: string; task: string; content: string; extraContext?: string; attachments: AiSendInput['attachments']; confirmConfidential: boolean; auditEntity: { type: string; id: string } }) {
    const userId = await this.currentUser.getId();
    const { metas, parts, needsVision } = await this.buildAttachments(opts.projectId, opts.attachments);
    const confidential = metas.filter((m) => m.isConfidential);
    if (confidential.length) {
      const external = await this.gateway.externalProviders(needsVision);
      if (external.length && !opts.confirmConfidential) {
        throw new ConflictException({
          code: 'CONFIDENTIAL_CONFIRM_REQUIRED',
          message: `Tài liệu mật (${confidential.map((m) => m.title).join(', ')}) sẽ được gửi tới dịch vụ AI bên ngoài (${external.join(', ')}). Xác nhận để tiếp tục.`,
          documents: confidential.map((m) => ({ documentId: m.documentId, title: m.title })), providers: external,
        });
      }
      if (external.length) {
        await this.audit.log({ entityType: opts.auditEntity.type, entityId: opts.auditEntity.id, action: 'AI_SEND_CONFIDENTIAL', after: { documents: confidential.map((m) => m.documentId), providers: external }, userId });
      }
    }
    const system = `${await this.config.prompt(opts.task)}\n\n${await this.projectContext(opts.projectId, opts.task)}${opts.extraContext ? `\n${opts.extraContext}` : ''}`;
    const result = await this.gateway.call({
      task: opts.task, projectId: opts.projectId, userId, needsVision,
      request: { system, messages: [{ role: 'user', parts: [{ type: 'text', text: opts.content }, ...parts] }], json: true, maxTokens: 8192, temperature: 0.2 },
    });
    const attachments = metas.map(({ documentId, versionNo, fileName, mode, pages, notes }) => ({ documentId, versionNo, fileName, mode, pages, notes }));
    return { result, attachments, hasDocs: metas.length > 0 };
  }

  private touch(conversationId: string) {
    return this.prisma.aiConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
  }

  /** Lấy nội dung tài liệu người dùng đã chọn: PDF → chữ theo trang (TEXT) hoặc ảnh trang (IMAGE); ảnh JPG/PNG → gửi ảnh. */
  private async buildAttachments(projectId: string, list: AiSendInput['attachments']) {
    const metas: AttachmentMeta[] = [];
    const parts: AiPart[] = [];
    let needsVision = false;
    let budget = AI_LIMITS.maxTextChars;
    for (const a of list) {
      const doc = await this.documents.get(projectId, a.documentId);
      const v = doc.versions[0];
      if (!v) throw new BadRequestException(`Tài liệu “${doc.title}” chưa có file`);
      const meta: AttachmentMeta = { documentId: doc.id, versionNo: v.versionNo, fileName: v.originalFileName, title: doc.title, mode: a.mode, pages: [], isConfidential: doc.isConfidential, notes: [] };
      if (a.mode === 'OCR') {
        // OCR chạy cục bộ (document-processor) – gửi chữ, không cần model vision; ghi rõ độ tin cậy để AI và người dùng thận trọng
        const r = await this.documents.ocr(projectId, doc.id, v.versionNo, a.pages);
        let text = '';
        const sent: number[] = [];
        for (const pg of r.data.pages) {
          if (!pg.text) continue;
          const chunk = `\n--- Trang ${pg.page} (OCR, độ tin cậy ${pg.mean_confidence ?? '?'}%, cần kiểm tra) ---\n${pg.text}\n`;
          if (chunk.length > budget) { meta.notes.push(`Dừng ở trang ${pg.page} do vượt giới hạn ${AI_LIMITS.maxTextChars.toLocaleString('vi-VN')} ký tự`); break; }
          budget -= chunk.length;
          text += chunk;
          sent.push(pg.page);
        }
        if (!sent.length) throw new BadRequestException(`“${doc.title}”: OCR không nhận dạng được chữ`);
        const low = r.data.pages.filter((p) => p.mean_confidence !== null && p.mean_confidence < r.data.low_confidence_threshold).map((p) => p.page);
        meta.notes.push(`Chữ nhận dạng bằng OCR – có thể sai, cần đối chiếu bản gốc${low.length ? `; trang độ tin cậy thấp: ${low.join(', ')}` : ''}`);
        parts.push({ type: 'text', text: `=== Tài liệu (OCR): ${v.originalFileName} (phiên bản ${v.versionNo}) – chữ do OCR nhận dạng, có thể sai ===${text}` });
        meta.pages = sent;
      } else if (IMAGE_EXT[v.extension]) {
        meta.mode = 'IMAGE';
        needsVision = true;
        const { absPath } = await this.documents.getVersionFile(projectId, doc.id, v.versionNo);
        parts.push({ type: 'text', text: `=== Ảnh: ${v.originalFileName} (phiên bản ${v.versionNo}) ===` });
        parts.push({ type: 'image', mime: IMAGE_EXT[v.extension], data: (await readFile(absPath)).toString('base64') });
      } else if (v.extension !== 'pdf') {
        throw new BadRequestException(`“${doc.title}”: chỉ gửi được file PDF hoặc ảnh JPG/PNG cho AI (file .${v.extension} chưa hỗ trợ)`);
      } else if (a.mode === 'IMAGE') {
        needsVision = true;
        const pages = (a.pages?.length ? [...new Set(a.pages)].sort((x, y) => x - y) : Array.from({ length: AI_LIMITS.defaultImagePages }, (_, i) => i + 1)).slice(0, AI_LIMITS.maxImagePagesPerDoc);
        const info = await this.documents.pdfText(projectId, doc.id, v.versionNo, [1]);
        const valid = pages.filter((p) => p <= info.data.page_count);
        if (!valid.length) throw new BadRequestException(`“${doc.title}” chỉ có ${info.data.page_count} trang`);
        if (a.pages && a.pages.length > AI_LIMITS.maxImagePagesPerDoc) meta.notes.push(`Chỉ gửi ${AI_LIMITS.maxImagePagesPerDoc} trang đầu đã chọn`);
        for (const p of valid) {
          parts.push({ type: 'text', text: `=== ${v.originalFileName} (phiên bản ${v.versionNo}) – trang ${p} ===` });
          parts.push({ type: 'image', mime: 'image/png', data: (await this.documents.pdfRender(projectId, doc.id, v.versionNo, p)).toString('base64') });
        }
        meta.pages = valid;
      } else {
        const r = await this.documents.pdfText(projectId, doc.id, v.versionNo, a.pages);
        const sent: number[] = [];
        const empty: number[] = [];
        let text = '';
        for (const pg of r.data.pages) {
          if (!pg.has_text) { empty.push(pg.page); continue; }
          const chunk = `\n--- Trang ${pg.page} ---\n${pg.text}\n`;
          if (chunk.length > budget) { meta.notes.push(`Dừng ở trang ${pg.page} do vượt giới hạn ${AI_LIMITS.maxTextChars.toLocaleString('vi-VN')} ký tự`); break; }
          budget -= chunk.length;
          text += chunk;
          sent.push(pg.page);
        }
        if (empty.length) meta.notes.push(`Trang ${empty.join(', ')} không có lớp chữ (có thể là bản scan) – chưa gửi; chọn chế độ ảnh với model hỗ trợ vision để AI đọc`);
        if (!sent.length) throw new BadRequestException(`“${doc.title}”: không trích được chữ từ trang đã chọn (có thể là bản scan). Chọn chế độ “Ảnh trang” với model hỗ trợ vision.`);
        parts.push({ type: 'text', text: `=== Tài liệu: ${v.originalFileName} (phiên bản ${v.versionNo}, ${r.data.page_count} trang) ===${text}` });
        meta.pages = sent;
      }
      metas.push(meta);
    }
    return { metas, parts, needsVision };
  }

  /** Thông tin dự án do người dùng nhập (nguồn USER_INPUT) – không gửi giá, chi phí, ngân sách. */
  private async projectContext(projectId: string, task: string): Promise<string> {
    const p = await this.prisma.project.findUniqueOrThrow({ where: { id: projectId }, include: { customer: { select: { name: true } } } });
    const lines = [
      `THÔNG TIN DỰ ÁN (người dùng nhập – nguồn USER_INPUT):`,
      `- Mã/tên: ${p.code} – ${p.name}`,
      p.customer ? `- Khách hàng: ${p.customer.name}` : null,
      p.projectType ? `- Loại công trình: ${p.projectType}` : null,
      p.location || p.siteAddress ? `- Địa điểm: ${[p.location, p.siteAddress].filter(Boolean).join(', ')}` : null,
      p.areaM2 ? `- Diện tích: ${p.areaM2.toString()} m²` : null,
      p.floors ? `- Số tầng: ${p.floors}` : null,
      p.headcount ? `- Số người sử dụng: ${p.headcount}` : null,
      p.durationDays ? `- Thời gian dự kiến: ${p.durationDays} ngày` : null,
      p.scopeOfWork ? `- Phạm vi công việc: ${p.scopeOfWork}` : null,
      p.note ? `- Ghi chú: ${p.note}` : null,
    ].filter(Boolean);
    if (task === 'BOQ_SUGGEST' || task === 'DESIGN') {
      const ds = await this.prisma.discipline.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
      lines.push(`DANH SÁCH BỘ MÔN (dùng mã ở trường "discipline"): ${ds.map((d) => `${d.code} = ${d.name}`).join('; ')}`);
    }
    return lines.join('\n');
  }

  // ───────── Đề xuất BOQ: chờ người dùng duyệt ─────────
  async listSuggestions(projectId: string, status?: string) {
    await this.assertProject(projectId);
    return this.prisma.aiSuggestion.findMany({
      where: { projectId, ...(status === 'PENDING' || status === 'ACCEPTED' || status === 'REJECTED' ? { status } : {}) },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async pending(id: string) {
    const s = await this.prisma.aiSuggestion.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Không tìm thấy đề xuất');
    if (s.status !== 'PENDING') throw new ConflictException('Đề xuất này đã được xử lý');
    return s;
  }

  /** Người dùng duyệt (có thể sửa) → tạo dòng BOQ trạng thái Nháp, KHÔNG có giá vốn (giá nhập sau từ nguồn kiểm chứng). */
  async accept(id: string, input: AiSuggestionAccept) {
    const s = await this.pending(id);
    const payload = s.payload as unknown as AiBoqItem;
    const item = boqItemSchema.parse({
      categoryId: input.categoryId, itemType: input.itemType, name: input.name, description: input.description, unitName: input.unitName,
      formulaType: 'MANUAL', formulaParams: input.quantity ? { quantity: input.quantity } : {},
      costSource: 'NONE', note: input.quantity ? `Cơ sở khối lượng: ${input.quantityBasis}` : 'Chưa có khối lượng – cần bóc tách/khảo sát',
    });
    const created = await this.boq.createItem(s.projectId, item, {
      sourceType: 'AI_SUGGESTION', method: 'AI đề xuất – người dùng duyệt',
      reference: `Đề xuất AI ${s.id}`,
      note: [`Nguồn AI: ${AI_ORIGINS[payload.origin] ?? payload.origin}`, payload.source ? `(${payload.source})` : null, input.quantity ? `Cơ sở khối lượng: ${input.quantityBasis}` : null].filter(Boolean).join(' '),
      afterCreate: async (tx, [itemId], userId) => {
        const r = await tx.aiSuggestion.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'ACCEPTED', boqItemId: itemId, decidedBy: userId, decidedAt: new Date() } });
        if (r.count !== 1) throw new ConflictException('Đề xuất này đã được xử lý');
        await this.audit.log({ entityType: 'ai_suggestion', entityId: id, action: 'ACCEPT', before: payload, after: { ...input, boqItemId: itemId }, userId }, tx);
      },
    });
    return { suggestion: await this.prisma.aiSuggestion.findUnique({ where: { id } }), item: created };
  }

  async reject(id: string, note: string | null) {
    await this.pending(id);
    const userId = await this.currentUser.getId();
    const r = await this.prisma.aiSuggestion.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', decidedBy: userId, decidedAt: new Date(), decisionNote: note } });
    if (r.count !== 1) throw new ConflictException('Đề xuất này đã được xử lý');
    await this.audit.log({ entityType: 'ai_suggestion', entityId: id, action: 'REJECT', after: { note }, userId });
    return this.prisma.aiSuggestion.findUnique({ where: { id } });
  }

  private async assertProject(projectId: string) {
    const p = await this.prisma.project.findFirst({ where: { id: projectId, deletedAt: null }, select: { id: true } });
    if (!p) throw new NotFoundException('Không tìm thấy dự án');
  }
}
