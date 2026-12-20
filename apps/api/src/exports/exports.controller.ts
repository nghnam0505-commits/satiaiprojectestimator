import { Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { companySettingsSchema, exportRequestSchema, type CompanySettings, type ExportRequest } from '@sati/shared-types';
import type { Response } from 'express';
import { UuidPipe } from '../common/uuid.pipe';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CompanyService } from './company.service';
import { ExportsService } from './exports.service';
import { Perm } from '../auth/decorators';

export function sendDownload(res: Response, abs: string, fileName: string, mime: string, sha256?: string) {
  const ascii = fileName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  if (sha256) res.setHeader('X-Content-SHA256', sha256);
  res.sendFile(abs);
}

@Perm('project.read', 'system.configure')
@Controller('settings/company')
export class CompanyController {
  constructor(private readonly company: CompanyService) {}

  @Get()
  get() {
    return this.company.get();
  }

  @Put()
  update(@Body(new ZodValidationPipe(companySettingsSchema)) body: CompanySettings) {
    return this.company.update(body);
  }

  @Post('logo')
  @UseInterceptors(FileInterceptor('file'))
  logo(@UploadedFile() file: Express.Multer.File) {
    return this.company.setLogo(file);
  }

  @Get('logo')
  async logoFile(@Res() res: Response) {
    const f = await this.company.logoFile();
    if (!f) throw new NotFoundException('Chưa có logo');
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(f.abs);
  }

  @Delete('logo')
  removeLogo() {
    return this.company.removeLogo();
  }
}

@Perm('cost.read')
@Controller()
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  @Perm('boq.read')
  @Post('projects/:projectId/boq/export')
  boq(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(exportRequestSchema)) body: ExportRequest) {
    return this.exports.exportBoq(projectId, body.format);
  }

  @Post('projects/:projectId/estimate/export')
  estimate(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(exportRequestSchema)) body: ExportRequest) {
    return this.exports.exportEstimate(projectId, body.format, body.revisionNo);
  }

  @Get('exports')
  list(@Query('projectId') projectId?: string, @Query('docType') docType?: string) {
    return this.exports.list({ projectId: projectId && /^[0-9a-f-]{36}$/i.test(projectId) ? projectId : undefined, docType });
  }

  @Get('exports/:id/download')
  async download(@Param('id', UuidPipe) id: string, @Res() res: Response) {
    const f = await this.exports.file(id);
    sendDownload(res, f.abs, f.log.fileName, f.mime, f.log.sha256);
  }
}
