import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ExportDocType, ExportFormat, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { AuditService } from '../audit/audit.service';
import { BoqService } from '../boq/boq.service';
import { CurrentUserService } from '../common/current-user.service';
import { safeFileName, StorageService } from '../documents/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildBoqDoc, buildInternalEstimateDoc, EstimateSnapshot } from './builders';
import { CompanyService } from './company.service';
import { DocModel } from './doc-model';
import { renderDocx } from './render-docx';
import { renderPdf } from './render-pdf';
import { renderXlsx } from './render-xlsx';

export const MIME: Record<ExportFormat, string> = {
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  PDF: 'application/pdf',
};
const str = (v: Prisma.Decimal | null | undefined) => (v === null || v === undefined ? null : v.toString());

function stamp(d: Date) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${g('year')}${g('month')}${g('day')}-${g('hour')}${g('minute')}${g('second')}`;
}

/**
 * Xuất hồ sơ (Module 12). Mỗi lần xuất tạo một file MỚI trong STORAGE_ROOT/exports và một dòng export_logs
 * (chỉ ghi thêm) gồm SHA-256 và tổng tiền để đối chiếu. Không bao giờ ghi đè file đã xuất.
 */
@Injectable()
export class ExportsService {
  constructor(
    private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly company: CompanyService,
    private readonly boq: BoqService, private readonly audit: AuditService, private readonly currentUser: CurrentUserService,
  ) {}

  render(m: DocModel, format: ExportFormat): Promise<Buffer> {
    return format === 'XLSX' ? renderXlsx(m) : format === 'DOCX' ? renderDocx(m) : renderPdf(m);
  }

  async save(m: DocModel, format: ExportFormat, meta: { projectId: string | null; docType: ExportDocType; refId?: string | null; refRevisionNo?: number | null; baseName: string; totals?: Record<string, string> }) {
    const buf = await this.render(m, format);
    const now = new Date();
    const fileName = safeFileName(`${meta.baseName}_${stamp(now)}.${format.toLowerCase()}`);
    const rel = path.posix.join('exports', meta.projectId ?? 'chung', `${now.getTime()}_${fileName}`);
    const abs = this.storage.resolve(rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, buf, { flag: 'wx' });
    const userId = await this.currentUser.getId();
    const log = await this.prisma.exportLog.create({
      data: {
        projectId: meta.projectId, docType: meta.docType, format, refId: meta.refId ?? null, refRevisionNo: meta.refRevisionNo ?? null,
        isDraft: !!m.draftMark, isConfidential: !!m.confidential, fileName, storagePath: rel, sizeBytes: BigInt(buf.length),
        sha256: createHash('sha256').update(buf).digest('hex'), totals: (meta.totals ?? undefined) as Prisma.InputJsonValue | undefined, createdBy: userId,
      },
    });
    await this.audit.log({ entityType: 'export', entityId: log.id, action: 'EXPORT', after: { docType: meta.docType, format, fileName, refRevisionNo: meta.refRevisionNo }, userId });
    return this.present(log);
  }

  present(l: Prisma.ExportLogGetPayload<{ include: { project: { select: { id: true; code: true; name: true } } } }> | Prisma.ExportLogGetPayload<object>) {
    return { ...l, sizeBytes: l.sizeBytes.toString(), downloadPath: `/exports/${l.id}/download` };
  }

  // ───────── BOQ chi tiết ─────────
  async exportBoq(projectId: string, format: ExportFormat) {
    const sheet = await this.boq.getSheet(projectId);
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { code: true, name: true, customer: { select: { name: true } } } });
    const { company, logo } = await this.company.header();
    const m = buildBoqDoc({
      project: { code: project!.code, name: project!.name, customerName: project!.customer?.name ?? null },
      disciplines: [...new Map(sheet.categories.map((c) => [c.discipline.id, c.discipline])).values()].sort((a, b) => a.sortOrder - b.sortOrder),
      categories: sheet.categories.map((c) => ({ id: c.id, code: c.code, name: c.name, disciplineId: c.disciplineId })),
      items: sheet.items.map((i) => ({
        code: i.code, name: i.name, description: i.description, brand: i.brand, model: i.model, origin: i.origin, unitName: i.unitName,
        quantity: str(i.quantity), unitCost: str(i.unitCost), costAmount: str(i.costAmount), note: i.note, categoryId: i.categoryId, status: i.status,
      })),
      summary: sheet.summary, lastRevisionNo: sheet.revisions[0]?.revisionNo ?? null, hasUnsavedChanges: sheet.hasUnsavedChanges,
    }, company, logo, new Date());
    return this.save(m, format, { projectId, docType: 'BOQ', refId: sheet.id, refRevisionNo: sheet.revisions[0]?.revisionNo ?? null, baseName: `BOQ_${project!.code}`, totals: { boqTotal: sheet.summary.total.total } });
  }

  // ───────── Dự toán nội bộ (từ phiên bản đã lưu – số liệu cố định) ─────────
  async exportEstimate(projectId: string, format: ExportFormat, revisionNo?: number) {
    const est = await this.prisma.estimate.findUnique({ where: { projectId }, select: { id: true, currentRevisionNo: true, project: { select: { code: true } } } });
    if (!est) throw new NotFoundException('Dự án chưa có dự toán');
    const no = revisionNo ?? est.currentRevisionNo;
    if (!no) throw new BadRequestException('Chưa có phiên bản dự toán – lưu phiên bản trước khi xuất (số liệu xuất phải cố định)');
    const rev = await this.prisma.estimateRevision.findUnique({ where: { estimateId_revisionNo: { estimateId: est.id, revisionNo: no } }, include: { approvals: { orderBy: { createdAt: 'desc' }, take: 1 } } });
    if (!rev) throw new NotFoundException(`Không tìm thấy phiên bản dự toán R${no}`);
    const a = rev.approvals[0];
    const approval = a ? (a.action === 'APPROVE' ? `Đã duyệt nội bộ (${a.createdAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })})` : `Không duyệt: ${a.note ?? ''}`) : null;
    const { company, logo } = await this.company.header();
    const snap = rev.snapshot as unknown as EstimateSnapshot;
    const m = buildInternalEstimateDoc(snap, { revisionNo: rev.revisionNo, createdAt: rev.createdAt, note: rev.note, approval }, company, logo);
    return this.save(m, format, {
      projectId, docType: 'INTERNAL_ESTIMATE', refId: rev.id, refRevisionNo: rev.revisionNo, baseName: `DuToanNoiBo_${est.project.code}_R${rev.revisionNo}`,
      totals: { totalCost: rev.totalCost.toString(), sellingPrice: rev.sellingPrice.toString(), profit: rev.profit.toString(), totalPayment: rev.totalPayment.toString() },
    });
  }

  async list(q: { projectId?: string; docType?: string }) {
    const docType = q.docType && q.docType in ExportDocType ? (q.docType as ExportDocType) : undefined;
    const rows = await this.prisma.exportLog.findMany({
      where: { ...(q.projectId ? { projectId: q.projectId } : {}), ...(docType ? { docType } : {}) },
      include: { project: { select: { id: true, code: true, name: true } } }, orderBy: { createdAt: 'desc' }, take: 300,
    });
    return rows.map((r) => this.present(r));
  }

  async file(id: string) {
    const l = await this.prisma.exportLog.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Không tìm thấy file đã xuất');
    const abs = this.storage.resolve(l.storagePath);
    await fs.access(abs).catch(() => { throw new NotFoundException('File đã xuất không còn trên ổ đĩa (kiểm tra thư mục lưu trữ / bản sao lưu)'); });
    return { log: l, abs, mime: MIME[l.format] };
  }
}
