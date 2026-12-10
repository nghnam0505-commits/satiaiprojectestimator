import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import {
  exportRequestSchema, quotationCancelSchema, quotationCreateSchema, quotationIssueSchema, quotationSyncSchema, quotationUpdateSchema,
  type ExportRequest, type QuotationUpdateInput,
} from '@sati/shared-types';
import { UuidPipe } from '../common/uuid.pipe';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { QuotationsService } from './quotations.service';
import { Perm } from '../auth/decorators';

@Perm('quotation.read', 'quotation.write')
@Controller('quotations')
export class QuotationsController {
  constructor(private readonly service: QuotationsService) {}

  @Get()
  list(@Query('projectId') projectId?: string) {
    return this.service.list(projectId && /^[0-9a-f-]{36}$/i.test(projectId) ? projectId : undefined);
  }

  @Post()
  create(@Body(new ZodValidationPipe(quotationCreateSchema)) body: { projectId: string; estimateRevisionNo: number; title?: string | null }) {
    return this.service.create(body);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.service.get(id);
  }

  @Put(':id')
  update(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(quotationUpdateSchema)) body: QuotationUpdateInput) {
    return this.service.update(id, body);
  }

  @Post(':id/sync')
  sync(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(quotationSyncSchema)) body: { expectedVersion: number; estimateRevisionNo: number }) {
    return this.service.sync(id, body);
  }

  @Perm('quotation.issue')
  @Post(':id/issue')
  issue(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(quotationIssueSchema)) body: { expectedVersion: number; note?: string | null }) {
    return this.service.issue(id, body);
  }

  @Perm('quotation.issue')
  @Post(':id/revise')
  revise(@Param('id', UuidPipe) id: string) {
    return this.service.revise(id);
  }

  @Perm('quotation.issue')
  @Post(':id/cancel')
  cancel(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(quotationCancelSchema)) body: { reason: string }) {
    return this.service.cancel(id, body.reason);
  }

  @Get(':id/revisions/:no')
  revision(@Param('id', UuidPipe) id: string, @Param('no', ParseIntPipe) no: number) {
    return this.service.revision(id, no);
  }

  @Perm('quotation.read')
  @Post(':id/export')
  export(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(exportRequestSchema)) body: ExportRequest) {
    return this.service.export(id, body.format, body.revisionNo);
  }
}
