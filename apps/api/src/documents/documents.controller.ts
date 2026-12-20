import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Query, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { documentUploadMetaSchema, type DocumentUploadMeta } from '@sati/shared-types';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { DocumentsService } from './documents.service';
import { Perm } from '../auth/decorators';

const uploadBodySchema = documentUploadMetaSchema.extend({ title: z.string().trim().max(255).optional() });
const ocrRequestSchema = z.object({ pages: z.array(z.number().int().min(1)).max(10, 'OCR tối đa 10 trang mỗi lần').optional() });
const versionBodySchema = z.object({ note: z.string().trim().max(1000).optional() });

@Perm('document.read', 'document.write')
@Controller('projects/:projectId/documents')
export class DocumentsController {
  constructor(private readonly service: DocumentsService) {}

  @Get()
  list(@Param('projectId', UuidPipe) projectId: string) {
    return this.service.list(projectId);
  }

  @Get(':documentId')
  get(@Param('projectId', UuidPipe) projectId: string, @Param('documentId', UuidPipe) documentId: string) {
    return this.service.get(projectId, documentId);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @Param('projectId', UuidPipe) projectId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body(new ZodValidationPipe(uploadBodySchema)) body: DocumentUploadMeta & { title?: string },
  ) {
    return this.service.upload(projectId, file, body);
  }

  @Post(':documentId/versions')
  @UseInterceptors(FileInterceptor('file'))
  addVersion(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('documentId', UuidPipe) documentId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body(new ZodValidationPipe(versionBodySchema)) body: { note?: string },
  ) {
    return this.service.addVersion(projectId, documentId, file, body.note);
  }

  @Get(':documentId/versions/:versionNo/download')
  async download(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('documentId', UuidPipe) documentId: string,
    @Param('versionNo', ParseIntPipe) versionNo: number,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ) {
    const { version, absPath } = await this.service.getVersionFile(projectId, documentId, versionNo);
    const disposition = inline === 'true' ? 'inline' : 'attachment';
    const ascii = version.originalFileName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    res.setHeader('Content-Type', version.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(version.originalFileName)}`);
    res.setHeader('X-Content-SHA256', version.sha256);
    res.sendFile(absPath);
  }

  @Get(':documentId/versions/:versionNo/excel-structure')
  excelStructure(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('documentId', UuidPipe) documentId: string,
    @Param('versionNo', ParseIntPipe) versionNo: number,
  ) {
    return this.service.excelStructure(projectId, documentId, versionNo);
  }

  /** OCR (Tesseract, chạy cục bộ) – xem trước chữ nhận dạng được kèm độ tin cậy */
  @Perm('document.read')
  @Post(':documentId/versions/:versionNo/ocr')
  ocr(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('documentId', UuidPipe) documentId: string,
    @Param('versionNo', ParseIntPipe) versionNo: number,
    @Body(new ZodValidationPipe(ocrRequestSchema)) body: { pages?: number[] },
  ) {
    return this.service.ocr(projectId, documentId, versionNo, body.pages);
  }

  @Perm('document.delete')
  @Delete(':documentId')
  remove(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('documentId', UuidPipe) documentId: string,
    @Query('confirm') confirm?: string,
  ) {
    return this.service.remove(projectId, documentId, confirm === 'true');
  }
}
