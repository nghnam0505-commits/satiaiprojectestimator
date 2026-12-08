import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { openAsBlob } from 'node:fs';
import { getExtension, isAllowedDocument, ALLOWED_DOCUMENT_EXTENSIONS, type DocumentUploadMeta } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { loadEnv } from '../config/env';
import { decodeOriginalName, StorageService } from './storage.service';

export interface PdfTextResult {
  page_count: number;
  pages: { page: number; text: string; chars: number; has_text: boolean; width_pt: number; height_pt: number }[];
  method: string;
  ocr: boolean;
}

/** Kết quả OCR (Tesseract) – độ tin cậy 0–100; chữ OCR có thể sai, người dùng phải kiểm tra */
export interface OcrPage { page: number; text: string; chars: number; words: number; low_confidence_words: number; mean_confidence: number | null; lang: string }
export interface OcrResult { page_count: number; pages: OcrPage[]; method: string; ocr: true; low_confidence_threshold: number }
export const OCR_MAX_PAGES = 10;
const OCR_IMAGE_EXT = ['png', 'jpg', 'jpeg'];

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  dwg: 'application/acad',
  dxf: 'image/vnd.dxf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
  ) {}

  async list(projectId: string) {
    await this.assertProject(projectId);
    const docs = await this.prisma.projectDocument.findMany({
      where: { projectId, deletedAt: null },
      include: { versions: { orderBy: { versionNo: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    });
    return docs.map(({ versions, ...d }) => ({ ...d, latestVersion: versions[0] ?? null }));
  }

  async get(projectId: string, documentId: string) {
    const doc = await this.prisma.projectDocument.findFirst({
      where: { id: documentId, projectId, deletedAt: null },
      include: { versions: { orderBy: { versionNo: 'desc' } } },
    });
    if (!doc) throw new NotFoundException('Không tìm thấy tài liệu');
    return doc;
  }

  async upload(projectId: string, file: Express.Multer.File | undefined, meta: DocumentUploadMeta & { title?: string }) {
    if (!file) throw new BadRequestException('Chưa chọn file');
    try {
      await this.assertProject(projectId);
      const originalName = decodeOriginalName(file.originalname);
      const ext = this.assertExtension(originalName);
      const userId = await this.currentUser.getId();
      const sha256 = await this.storage.sha256(file.path);
      const duplicate = await this.findDuplicate(projectId, sha256);

      const doc = await this.prisma.projectDocument.create({
        data: {
          projectId,
          title: meta.title?.trim() || originalName,
          category: meta.category,
          description: meta.description,
          isConfidential: meta.isConfidential,
          currentVersionNo: 1,
          createdBy: userId,
          updatedBy: userId,
        },
      });
      try {
        const storagePath = await this.storage.storeVersion(file.path, projectId, doc.id, 1, originalName);
        const version = await this.prisma.$transaction(async (tx) => {
          const v = await tx.documentVersion.create({
            data: {
              documentId: doc.id, versionNo: 1, originalFileName: originalName, extension: ext,
              mimeType: MIME_BY_EXT[ext] ?? file.mimetype, sizeBytes: BigInt(file.size), sha256, storagePath, uploadedBy: userId,
            },
          });
          await this.audit.log({ entityType: 'document', entityId: doc.id, action: 'UPLOAD', after: { ...doc, version: v }, userId }, tx);
          return v;
        });
        return { ...doc, latestVersion: version, duplicateOf: duplicate };
      } catch (e) {
        await this.prisma.projectDocument.delete({ where: { id: doc.id } }).catch(() => undefined);
        throw e;
      }
    } finally {
      await this.storage.removeTemp(file.path);
    }
  }

  async addVersion(projectId: string, documentId: string, file: Express.Multer.File | undefined, note?: string) {
    if (!file) throw new BadRequestException('Chưa chọn file');
    try {
      const doc = await this.get(projectId, documentId);
      const originalName = decodeOriginalName(file.originalname);
      const ext = this.assertExtension(originalName);
      const userId = await this.currentUser.getId();
      const sha256 = await this.storage.sha256(file.path);
      if (doc.versions[0]?.sha256 === sha256) {
        throw new BadRequestException('File giống hệt phiên bản hiện tại, không cần tải lên lại');
      }
      const versionNo = doc.currentVersionNo + 1;
      const storagePath = await this.storage.storeVersion(file.path, projectId, documentId, versionNo, originalName);
      return await this.prisma.$transaction(async (tx) => {
        // Khóa lạc quan theo currentVersionNo để tránh hai người cùng tạo một số phiên bản.
        const r = await tx.projectDocument.updateMany({
          where: { id: documentId, currentVersionNo: doc.currentVersionNo },
          data: { currentVersionNo: versionNo, updatedBy: userId },
        });
        if (r.count !== 1) throw new BadRequestException('Tài liệu vừa được cập nhật, vui lòng tải lại');
        const v = await tx.documentVersion.create({
          data: {
            documentId, versionNo, originalFileName: originalName, extension: ext,
            mimeType: MIME_BY_EXT[ext] ?? file.mimetype, sizeBytes: BigInt(file.size), sha256, storagePath, note, uploadedBy: userId,
          },
        });
        await this.audit.log({ entityType: 'document', entityId: documentId, action: 'NEW_VERSION', after: v, userId }, tx);
        return v;
      });
    } finally {
      await this.storage.removeTemp(file.path);
    }
  }

  async getVersionFile(projectId: string, documentId: string, versionNo: number) {
    const doc = await this.get(projectId, documentId);
    const v = doc.versions.find((x) => x.versionNo === versionNo);
    if (!v) throw new NotFoundException('Không tìm thấy phiên bản tài liệu');
    return { version: v, absPath: this.storage.resolve(v.storagePath) };
  }

  /** Xóa mềm: ẩn khỏi danh sách, file và lịch sử phiên bản vẫn giữ để phục hồi/kiểm tra. */
  async remove(projectId: string, documentId: string, confirm: boolean) {
    if (!confirm) throw new BadRequestException('Cần xác nhận trước khi xóa tài liệu (confirm=true)');
    const doc = await this.get(projectId, documentId);
    const userId = await this.currentUser.getId();
    return this.prisma.$transaction(async (tx) => {
      await tx.projectDocument.update({ where: { id: documentId }, data: { deletedAt: new Date(), updatedBy: userId } });
      await this.audit.log({ entityType: 'document', entityId: documentId, action: 'SOFT_DELETE', before: { ...doc, versions: undefined }, userId }, tx);
      return { id: documentId, deleted: true };
    });
  }

  /** Gửi file Excel sang document-processor (Python) để phân tích cấu trúc sheet. Không gọi AI. */
  async excelStructure(projectId: string, documentId: string, versionNo: number) {
    const { version, absPath } = await this.getXlsxVersion(projectId, documentId, versionNo);
    const body = await this.postToProcessor('/excel/inspect', absPath, version.originalFileName, {}, 'Không phân tích được file Excel');
    return { source: { documentId, versionNo, fileName: version.originalFileName, sha256: version.sha256 }, ...body };
  }

  /** Đọc dữ liệu thô của vùng dòng (giá trị, công thức, lỗi) – phục vụ import có mapping. */
  async excelRows(
    projectId: string, documentId: string, versionNo: number,
    params: { sheet: string; startRow: number; endRow?: number; columns: string[] },
  ) {
    const { version, absPath } = await this.getXlsxVersion(projectId, documentId, versionNo);
    const fields: Record<string, string> = { sheet: params.sheet, start_row: String(params.startRow), columns: params.columns.join(',') };
    if (params.endRow) fields.end_row = String(params.endRow);
    const body = await this.postToProcessor('/excel/rows', absPath, version.originalFileName, fields, 'Không đọc được dữ liệu Excel');
    return { version, data: body };
  }

  /** Chữ trích từ PDF (lớp text) theo trang – dùng làm ngữ cảnh khi người dùng chủ động gửi AI phân tích. */
  async pdfText(projectId: string, documentId: string, versionNo: number, pages?: number[]) {
    const { version, absPath } = await this.getPdfVersion(projectId, documentId, versionNo);
    const fields: Record<string, string> = pages?.length ? { pages: pages.join(',') } : {};
    const body = await this.postToProcessor('/pdf/text', absPath, version.originalFileName, fields, 'Không đọc được file PDF');
    return { version, data: body as unknown as PdfTextResult };
  }

  /** Ảnh PNG của 1 trang PDF (gửi cho model có vision khi trang không có lớp chữ, VD bản scan). */
  async pdfRender(projectId: string, documentId: string, versionNo: number, page: number): Promise<Buffer> {
    const { version, absPath } = await this.getPdfVersion(projectId, documentId, versionNo);
    const res = await this.callProcessor('/pdf/render', absPath, version.originalFileName, { page: String(page), dpi: '110' });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
      throw new BadRequestException(typeof body.detail === 'string' ? body.detail : 'Không tạo được ảnh trang PDF');
    }
    return Buffer.from(await res.arrayBuffer());
  }

  /** OCR trang PDF scan / ảnh JPG-PNG bằng Tesseract (chạy cục bộ trong document-processor, không gửi ra ngoài). */
  async ocr(projectId: string, documentId: string, versionNo: number, pages?: number[]): Promise<{ version: { versionNo: number; originalFileName: string }; data: OcrResult }> {
    const { version, absPath } = await this.getVersionFile(projectId, documentId, versionNo);
    if (OCR_IMAGE_EXT.includes(version.extension)) {
      const b = await this.postToProcessor('/image/ocr', absPath, version.originalFileName, {}, 'Không OCR được ảnh');
      const { method, ocr, low_confidence_threshold, ...page } = b as unknown as OcrPage & { method: string; ocr: true; low_confidence_threshold: number };
      return { version, data: { page_count: 1, pages: [{ ...page, page: 1 }], method, ocr, low_confidence_threshold } };
    }
    if (version.extension !== 'pdf') throw new BadRequestException('OCR chỉ áp dụng cho PDF hoặc ảnh JPG/PNG');
    const wanted = pages?.length ? [...new Set(pages)].sort((a, b) => a - b) : undefined;
    if (wanted && wanted.length > OCR_MAX_PAGES) throw new BadRequestException(`OCR tối đa ${OCR_MAX_PAGES} trang mỗi lần`);
    const list = wanted ?? Array.from({ length: Math.min(OCR_MAX_PAGES, (await this.pdfText(projectId, documentId, versionNo, [1])).data.page_count) }, (_, i) => i + 1);
    const body = await this.postToProcessor('/pdf/ocr', absPath, version.originalFileName, { pages: list.join(',') }, 'Không OCR được file PDF');
    return { version, data: body as unknown as OcrResult };
  }

  /** Phân tích bản vẽ DXF/DWG trong document-processor (chạy cục bộ, không gọi AI). */
  async cadAnalyze(projectId: string, documentId: string, versionNo: number) {
    const { version, absPath } = await this.getVersionFile(projectId, documentId, versionNo);
    if (version.extension !== 'dxf' && version.extension !== 'dwg') throw new BadRequestException('Chỉ phân tích được bản vẽ .dxf hoặc .dwg');
    const body = await this.postToProcessor(`/cad/${version.extension}`, absPath, version.originalFileName, {}, 'Không đọc được bản vẽ');
    return { version, data: body };
  }

  private async getPdfVersion(projectId: string, documentId: string, versionNo: number) {
    const r = await this.getVersionFile(projectId, documentId, versionNo);
    if (r.version.extension !== 'pdf') throw new BadRequestException('Chỉ đọc được file PDF');
    return r;
  }

  private async getXlsxVersion(projectId: string, documentId: string, versionNo: number) {
    const r = await this.getVersionFile(projectId, documentId, versionNo);
    if (!['xlsx', 'xlsm'].includes(r.version.extension)) {
      throw new BadRequestException('Chỉ phân tích được file .xlsx (file .xls cần lưu lại dạng .xlsx)');
    }
    return r;
  }

  private async callProcessor(path: string, absPath: string, fileName: string, fields: Record<string, string>): Promise<Response> {
    const url = `${loadEnv().DOCUMENT_PROCESSOR_URL}${path}`;
    const form = new FormData();
    form.append('file', await openAsBlob(absPath), fileName);
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    try {
      return await fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(120_000) });
    } catch (e) {
      this.logger.warn(`Không kết nối được document-processor: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Dịch vụ xử lý tài liệu (document-processor) chưa chạy hoặc không phản hồi');
    }
  }

  private async postToProcessor(path: string, absPath: string, fileName: string, fields: Record<string, string>, failMsg: string) {
    const res = await this.callProcessor(path, absPath, fileName, fields);
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const detail = body.detail;
      if (res.status === 503) throw new ServiceUnavailableException(typeof detail === 'string' ? detail : failMsg);
      throw new BadRequestException(typeof detail === 'string' ? detail : failMsg);
    }
    return body;
  }

  private assertExtension(fileName: string) {
    if (!isAllowedDocument(fileName)) {
      throw new BadRequestException(`Định dạng file không được hỗ trợ. Cho phép: ${ALLOWED_DOCUMENT_EXTENSIONS.join(', ')}`);
    }
    return getExtension(fileName);
  }

  private async assertProject(projectId: string) {
    const p = await this.prisma.project.findFirst({ where: { id: projectId, deletedAt: null }, select: { id: true } });
    if (!p) throw new NotFoundException('Không tìm thấy dự án');
  }

  private async findDuplicate(projectId: string, sha256: string) {
    const v = await this.prisma.documentVersion.findFirst({
      where: { sha256, document: { projectId, deletedAt: null } },
      include: { document: { select: { id: true, title: true } } },
    });
    return v ? { documentId: v.document.id, title: v.document.title, versionNo: v.versionNo } : null;
  }
}
