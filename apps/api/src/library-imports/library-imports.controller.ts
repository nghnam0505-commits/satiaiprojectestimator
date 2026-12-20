import { Body, Controller, Get, Param, Post, Res, UploadedFile, UseInterceptors, type Type } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { LibraryImportKind } from '@prisma/client';
import {
  LIBRARY_IMPORT_KINDS, LIBRARY_IMPORT_PATHS, libraryImportConfirmSchema, libraryImportPreviewSchema,
  type LibraryImportConfirmInput, type LibraryImportPreviewInput, type PermissionCode,
} from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { Perm } from '../auth/decorators';
import { LibraryImportsService } from './library-imports.service';

const MAX_SIZE = 10 * 1024 * 1024;

/**
 * Tạo controller cho một loại thư viện: /library-imports/<loại>/(template | preview | :id | :id/confirm | :id/cancel).
 * Quyền giống form nhập tay của loại đó.
 */
function makeController(kind: LibraryImportKind, read: PermissionCode[], write: PermissionCode[]): Type<unknown> {
  @Perm(read, write)
  @Controller(`library-imports/${LIBRARY_IMPORT_PATHS[kind]}`)
  class LibraryImportController {
    constructor(readonly service: LibraryImportsService) {}

    /** File mẫu .xlsx: sheet Dữ liệu (chỉ tiêu đề) + sheet Hướng dẫn. */
    @Get('template')
    async template(@Res() res: Response) {
      const buf = await this.service.template(kind);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="mau-nhap-${LIBRARY_IMPORT_PATHS[kind]}.xlsx"; filename*=UTF-8''${encodeURIComponent(`Mẫu nhập ${LIBRARY_IMPORT_KINDS[kind].toLowerCase()}.xlsx`)}`,
      );
      res.send(buf);
    }

    @Get()
    list() {
      return this.service.list(kind);
    }

    /** Bước 1: tải file → xem trước (chưa ghi vào thư viện). */
    @Post('preview')
    @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIZE, files: 1 } }))
    preview(@UploadedFile() file: Express.Multer.File, @Body(new ZodValidationPipe(libraryImportPreviewSchema)) body: LibraryImportPreviewInput) {
      return this.service.preview(kind, file, body);
    }

    @Get(':id')
    get(@Param('id', UuidPipe) id: string) {
      return this.service.get(kind, id);
    }

    /** Bước 2: xác nhận → ghi trong một giao dịch. */
    @Post(':id/confirm')
    confirm(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(libraryImportConfirmSchema)) body: LibraryImportConfirmInput) {
      return this.service.confirm(kind, id, body);
    }

    @Post(':id/cancel')
    cancel(@Param('id', UuidPipe) id: string) {
      return this.service.cancel(kind, id);
    }
  }
  Object.defineProperty(LibraryImportController, 'name', { value: `LibraryImport${kind}Controller` });
  return LibraryImportController;
}

export const LIBRARY_IMPORT_CONTROLLERS = [
  makeController('MATERIAL', ['material.read'], ['material.write']),
  makeController('SUPPLIER', ['material.read'], ['material.write']),
  makeController('NORM', ['cost.read'], ['library.write']),
  makeController('LABOR_RATE', ['cost.read'], ['library.write']),
];
