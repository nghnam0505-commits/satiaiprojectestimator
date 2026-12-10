import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { importConfirmSchema, importCreateSchema, type ImportConfirmInput, type ImportCreateInput } from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { ImportsService } from './imports.service';
import { Perm } from '../auth/decorators';

/** Import bảng dự toán / báo giá SatiGroup từ Excel (Phần 18). */
@Perm('material.read', 'material.write')
@Controller('imports')
export class ImportsController {
  constructor(private readonly service: ImportsService) {}

  @Get()
  list(@Query('projectId') projectId?: string) {
    return this.service.list(projectId || undefined);
  }

  /** Tạo phiên nháp + xem trước (chưa ghi vào thư viện). */
  @Post()
  create(@Body(new ZodValidationPipe(importCreateSchema)) body: ImportCreateInput) {
    return this.service.create(body);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.service.get(id);
  }

  @Post(':id/confirm')
  confirm(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(importConfirmSchema)) body: ImportConfirmInput) {
    return this.service.confirm(id, body);
  }

  @Post(':id/cancel')
  cancel(@Param('id', UuidPipe) id: string) {
    return this.service.cancel(id);
  }
}
