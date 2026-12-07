import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ExportFormat, Prisma } from '@prisma/client';
import type { QuotationUpdateInput } from '@sati/shared-types';
import { AuditService } from '../audit/audit.service';
import { nextSequence } from '../common/code-sequence';
import { CurrentUserService } from '../common/current-user.service';
import { buildCustomerView, EstimateViewSource } from '../estimates/customer-view';
import { buildQuotationDoc, quotationItemsFrom, QuotationSnapshot } from '../exports/builders';
import { CompanyService } from '../exports/company.service';
import { CompanyHeader } from '../exports/doc-model';
import { ExportsService } from '../exports/exports.service';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
const include = {
  project: { select: { id: true, code: true, name: true, customer: { select: { id: true, name: true, address: true } } } },
  items: { orderBy: { sortOrder: 'asc' as const } },
  revisions: { orderBy: { revisionNo: 'desc' as const }, select: { id: true, revisionNo: true, totalPayment: true, note: true, issuedAt: true } },
  estimateRevision: { select: { id: true, revisionNo: true, createdAt: true } },
};
type QFull = Prisma.QuotationGetPayload<{ include: typeof include }>;

function todayVn(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

/**
 * Báo giá khách hàng (Phần 11.4). Lập từ phiên bản dự toán ĐÃ DUYỆT NỘI BỘ; giá, thuế, tổng tiền sao chép nguyên từ phiên bản đó
 * (không tính lại, không sửa tay ở đây). Dòng báo giá chỉ chứa thông tin bán hàng – không có giá vốn, chi phí, lợi nhuận.
 * Phát hành = lưu snapshot bất biến (quotation_revisions, trigger chặn sửa/xóa).
 */
@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly currentUser: CurrentUserService,
    private readonly company: CompanyService, private readonly exports: ExportsService,
  ) {}

  private present(q: QFull) {
    return {
      ...q,
      subtotal: q.subtotal.toString(), discount: q.discount.toString(), afterDiscount: q.afterDiscount.toString(), vatTotal: q.vatTotal.toString(), totalPayment: q.totalPayment.toString(),
      quoteDate: q.quoteDate.toISOString().slice(0, 10),
      items: q.items.map((i) => ({ ...i, quantity: i.quantity.toString(), unitPrice: i.unitPrice.toString(), amount: i.amount.toString(), taxRate: i.taxRate?.toString() ?? null })),
      revisions: q.revisions.map((r) => ({ ...r, totalPayment: r.totalPayment.toString() })),
    };
  }

  private async full(id: string) {
    const q = await this.prisma.quotation.findUnique({ where: { id }, include });
    if (!q) throw new NotFoundException('Không tìm thấy báo giá');
    return q;
  }

  async list(projectId?: string) {
    const rows = await this.prisma.quotation.findMany({
      where: projectId ? { projectId } : {}, orderBy: { createdAt: 'desc' },
      include: { project: { select: { id: true, code: true, name: true } } },
    });
    return rows.map((q) => ({
      id: q.id, code: q.code, title: q.title, status: q.status, projectId: q.projectId, project: q.project, estimateRevisionNo: q.estimateRevisionNo,
      quoteDate: q.quoteDate.toISOString().slice(0, 10), currentRevisionNo: q.currentRevisionNo, recipientName: q.recipientName,
      totalPayment: q.totalPayment.toString(), issuedAt: q.issuedAt, updatedAt: q.updatedAt,
    }));
  }

  async get(id: string) {
    return this.present(await this.full(id));
  }

  /** Phiên bản dự toán phải có lần duyệt gần nhất là APPROVE. */
  private async approvedRevision(projectId: string, revisionNo: number) {
    const est = await this.prisma.estimate.findUnique({ where: { projectId }, select: { id: true } });
    if (!est) throw new BadRequestException('Dự án chưa có dự toán');
    const rev = await this.prisma.estimateRevision.findUnique({
      where: { estimateId_revisionNo: { estimateId: est.id, revisionNo } },
      include: { approvals: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!rev) throw new NotFoundException(`Không tìm thấy phiên bản dự toán R${revisionNo}`);
    if (rev.approvals[0]?.action !== 'APPROVE') throw new BadRequestException(`Phiên bản dự toán R${revisionNo} chưa được duyệt nội bộ – chỉ lập báo giá từ dự toán đã duyệt`);
    const view = buildCustomerView(rev.snapshot as unknown as EstimateViewSource);
    if (!view.lines.length) throw new BadRequestException('Phiên bản dự toán không có dòng nào có giá bán');
    if (view.notes.length) throw new BadRequestException(`Phiên bản dự toán chưa đủ dữ liệu cho báo giá: ${view.notes.join('; ')}`);
    return { rev, view };
  }

  private totalsData(view: ReturnType<typeof buildCustomerView>) {
    const t = view.totals;
    return {
      subtotal: new Prisma.Decimal(t.subtotal), discount: new Prisma.Decimal(t.discount), afterDiscount: new Prisma.Decimal(t.afterDiscount),
      vatTotal: new Prisma.Decimal(t.vatTotal), totalPayment: new Prisma.Decimal(t.totalPayment),
      vatByRate: t.vatByRate.map((v) => ({ key: v.key, rate: v.rate, vat: v.vat })) as Prisma.InputJsonValue,
    };
  }

  private itemsData(view: ReturnType<typeof buildCustomerView>) {
    return quotationItemsFrom(view).map((i) => ({
      ...i, quantity: new Prisma.Decimal(i.quantity), unitPrice: new Prisma.Decimal(i.unitPrice), amount: new Prisma.Decimal(i.amount),
      taxRate: i.taxRate === null || i.taxRate === undefined ? null : new Prisma.Decimal(i.taxRate),
    }));
  }

  async create(input: { projectId: string; estimateRevisionNo: number; title?: string | null }) {
    const project = await this.prisma.project.findFirst({ where: { id: input.projectId, deletedAt: null }, include: { customer: true } });
    if (!project) throw new NotFoundException('Không tìm thấy dự án');
    const { rev, view } = await this.approvedRevision(input.projectId, input.estimateRevisionNo);
    const userId = await this.currentUser.getId();
    const id = await this.prisma.$transaction(async (tx) => {
      const today = todayVn();
      const seq = await nextSequence(tx, `quotation-${today.slice(0, 4)}`);
      const q = await tx.quotation.create({
        data: {
          projectId: project.id, code: `BG-${today.slice(0, 4)}-${String(seq).padStart(4, '0')}`, estimateRevisionId: rev.id, estimateRevisionNo: rev.revisionNo,
          title: input.title || `Báo giá ${project.name}`, recipientName: project.customer?.name ?? null, recipientAddress: project.customer?.address ?? null,
          quoteDate: new Date(`${today}T00:00:00.000Z`), ...this.totalsData(view), createdBy: userId, updatedBy: userId,
          items: { create: this.itemsData(view) },
        },
      });
      await this.audit.log({ entityType: 'quotation', entityId: q.id, action: 'CREATE', after: { code: q.code, estimateRevisionNo: rev.revisionNo, totalPayment: view.totals.totalPayment }, userId }, tx);
      return q.id;
    });
    return this.get(id);
  }

  private async lockDraft(tx: Tx, q: { id: string; status: string; version: number }, expectedVersion: number, data: Prisma.QuotationUpdateInput) {
    if (q.status !== 'DRAFT') throw new BadRequestException(q.status === 'ISSUED' ? 'Báo giá đã phát hành – bấm “Sửa đổi” để tạo bản sửa đổi' : 'Báo giá đã hủy');
    const u = await tx.quotation.updateMany({ where: { id: q.id, version: expectedVersion, status: 'DRAFT' }, data: { ...(data as Prisma.QuotationUpdateManyMutationInput), version: { increment: 1 } } });
    if (!u.count) throw new ConflictException('Báo giá vừa được thay đổi ở nơi khác – tải lại trước khi lưu');
  }

  async update(id: string, input: QuotationUpdateInput) {
    const q = await this.full(id);
    const userId = await this.currentUser.getId();
    const { expectedVersion, quoteDate, ...rest } = input;
    await this.prisma.$transaction(async (tx) => {
      await this.lockDraft(tx, q, expectedVersion, { ...rest, quoteDate: new Date(`${quoteDate}T00:00:00.000Z`), updatedBy: userId });
      await this.audit.log({ entityType: 'quotation', entityId: id, action: 'UPDATE', before: { title: q.title, paymentTerms: q.paymentTerms, validityDays: q.validityDays }, after: input, userId }, tx);
    });
    return this.get(id);
  }

  /** Cập nhật dòng + tổng tiền theo một phiên bản dự toán đã duyệt khác (chỉ khi đang nháp). */
  async sync(id: string, input: { expectedVersion: number; estimateRevisionNo: number }) {
    const q = await this.full(id);
    const { rev, view } = await this.approvedRevision(q.projectId, input.estimateRevisionNo);
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await this.lockDraft(tx, q, input.expectedVersion, { estimateRevisionNo: rev.revisionNo, ...this.totalsData(view), updatedBy: userId });
      await tx.quotation.update({ where: { id }, data: { estimateRevision: { connect: { id: rev.id } } } });
      await tx.quotationItem.deleteMany({ where: { quotationId: id } });
      await tx.quotationItem.createMany({ data: this.itemsData(view).map((i) => ({ ...i, quotationId: id })) });
      await this.audit.log({ entityType: 'quotation', entityId: id, action: 'SYNC_ESTIMATE', before: { estimateRevisionNo: q.estimateRevisionNo, totalPayment: q.totalPayment.toString() }, after: { estimateRevisionNo: rev.revisionNo, totalPayment: view.totals.totalPayment }, userId }, tx);
    });
    return this.get(id);
  }

  private snapshotOf(q: QFull, revisionNo: number | null, status: string): QuotationSnapshot {
    return {
      code: q.code, title: q.title, status, revisionNo, quoteDate: q.quoteDate.toISOString().slice(0, 10), validityDays: q.validityDays,
      project: { code: q.project.code, name: q.project.name },
      recipientName: q.recipientName, recipientAddress: q.recipientAddress, attentionTo: q.attentionTo,
      terms: { paymentTerms: q.paymentTerms, deliveryTerms: q.deliveryTerms, warrantyTerms: q.warrantyTerms, otherTerms: q.otherTerms },
      note: q.note,
      items: q.items.map((i) => ({
        disciplineName: i.disciplineName, categoryName: i.categoryName, code: i.code, name: i.name, description: i.description, brand: i.brand, model: i.model,
        origin: i.origin, unitName: i.unitName, quantity: i.quantity.toString(), unitPrice: i.unitPrice.toString(), amount: i.amount.toString(), taxCode: i.taxCode,
      })),
      totals: {
        subtotal: q.subtotal.toString(), discount: q.discount.toString(), afterDiscount: q.afterDiscount.toString(), vatTotal: q.vatTotal.toString(), totalPayment: q.totalPayment.toString(),
        vatByRate: q.vatByRate as unknown as QuotationSnapshot['totals']['vatByRate'],
      },
    };
  }

  /** Phát hành: kiểm tra đủ điều kiện, lưu snapshot bất biến kèm thông tin công ty tại thời điểm phát hành. */
  async issue(id: string, input: { expectedVersion: number; note?: string | null }) {
    const q = await this.full(id);
    if (q.status !== 'DRAFT') throw new BadRequestException(q.status === 'ISSUED' ? 'Báo giá đã phát hành' : 'Báo giá đã hủy');
    if (!q.items.length) throw new BadRequestException('Báo giá chưa có dòng nào');
    await this.approvedRevision(q.projectId, q.estimateRevisionNo); // dự toán phải vẫn đang được duyệt
    const { company } = await this.company.get();
    if (!company?.name) throw new BadRequestException('Chưa khai báo thông tin công ty (Cài đặt hệ thống → Thông tin doanh nghiệp) – cần để in trên báo giá');
    if (!q.recipientName) throw new BadRequestException('Nhập tên khách hàng nhận báo giá (Kính gửi)');
    const userId = await this.currentUser.getId();
    const revisionNo = q.currentRevisionNo + 1;
    await this.prisma.$transaction(async (tx) => {
      const u = await tx.quotation.updateMany({ where: { id, version: input.expectedVersion, status: 'DRAFT' }, data: { status: 'ISSUED', currentRevisionNo: revisionNo, issuedAt: new Date(), version: { increment: 1 }, updatedBy: userId } });
      if (!u.count) throw new ConflictException('Báo giá vừa được thay đổi ở nơi khác – tải lại trước khi phát hành');
      const snapshot = { quotation: this.snapshotOf(q, revisionNo, 'ISSUED'), company } as unknown as Prisma.InputJsonValue;
      await tx.quotationRevision.create({ data: { quotationId: id, revisionNo, snapshot, totalPayment: q.totalPayment, note: input.note ?? null, issuedBy: userId } });
      await this.audit.log({ entityType: 'quotation', entityId: id, action: 'ISSUE', after: { revisionNo, totalPayment: q.totalPayment.toString() }, userId }, tx);
    });
    return this.get(id);
  }

  /** Mở lại để sửa sau khi phát hành – các bản đã phát hành vẫn giữ nguyên. */
  async revise(id: string) {
    const q = await this.full(id);
    if (q.status !== 'ISSUED') throw new BadRequestException('Chỉ sửa đổi báo giá đã phát hành');
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await tx.quotation.update({ where: { id }, data: { status: 'DRAFT', version: { increment: 1 }, updatedBy: userId } });
      await this.audit.log({ entityType: 'quotation', entityId: id, action: 'REVISE', after: { fromRevisionNo: q.currentRevisionNo }, userId }, tx);
    });
    return this.get(id);
  }

  async cancel(id: string, reason: string) {
    const q = await this.full(id);
    if (q.status === 'CANCELLED') throw new BadRequestException('Báo giá đã hủy');
    const userId = await this.currentUser.getId();
    await this.prisma.$transaction(async (tx) => {
      await tx.quotation.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, version: { increment: 1 }, updatedBy: userId } });
      await this.audit.log({ entityType: 'quotation', entityId: id, action: 'CANCEL', before: { status: q.status }, after: { reason }, userId }, tx);
    });
    return this.get(id);
  }

  async revision(id: string, revisionNo: number) {
    const r = await this.prisma.quotationRevision.findUnique({ where: { quotationId_revisionNo: { quotationId: id, revisionNo } } });
    if (!r) throw new NotFoundException('Không tìm thấy bản phát hành');
    return { ...r, totalPayment: r.totalPayment.toString() };
  }

  /** Xuất: có revisionNo → in đúng bản đã phát hành (snapshot); không có → bản nháp hiện tại (đóng dấu BẢN NHÁP). */
  async export(id: string, format: ExportFormat, revisionNo?: number) {
    const q = await this.full(id);
    const { company: currentCompany, logo } = await this.company.header();
    let snap: QuotationSnapshot;
    let company: CompanyHeader | null = currentCompany;
    if (revisionNo) {
      const r = await this.prisma.quotationRevision.findUnique({ where: { quotationId_revisionNo: { quotationId: id, revisionNo } } });
      if (!r) throw new NotFoundException('Không tìm thấy bản phát hành');
      const s = r.snapshot as unknown as { quotation: QuotationSnapshot; company: CompanyHeader | null };
      snap = s.quotation;
      company = s.company ?? currentCompany;
    } else {
      snap = this.snapshotOf(q, null, q.status === 'ISSUED' ? 'DRAFT' : q.status);
    }
    const m = buildQuotationDoc(snap, company, logo);
    return this.exports.save(m, format, {
      projectId: q.projectId, docType: 'QUOTATION', refId: q.id, refRevisionNo: revisionNo ?? null,
      baseName: `BaoGia_${q.code}${revisionNo ? `_L${revisionNo}` : '_NHAP'}`, totals: { totalPayment: snap.totals.totalPayment },
    });
  }
}
