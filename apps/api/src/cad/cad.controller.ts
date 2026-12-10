import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { cadToBoqSchema, type CadToBoqInput } from '@sati/shared-types';
import { UuidPipe } from '../common/uuid.pipe';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CadService } from './cad.service';
import { Perm } from '../auth/decorators';

/** Đọc bản vẽ CAD (DXF/DWG) – Sprint 8 */
@Perm('document.read', 'document.write')
@Controller('projects/:projectId')
export class CadController {
  constructor(private readonly cad: CadService) {}

  @Post('documents/:documentId/versions/:versionNo/cad-analysis')
  analyze(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('documentId', UuidPipe) documentId: string,
    @Param('versionNo', ParseIntPipe) versionNo: number,
  ) {
    return this.cad.analyze(projectId, documentId, versionNo);
  }

  @Get('cad-analyses')
  list(@Param('projectId', UuidPipe) projectId: string) {
    return this.cad.list(projectId);
  }

  @Get('cad-analyses/:id')
  get(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string) {
    return this.cad.get(projectId, id);
  }

  @Perm(['document.read', 'boq.write'])
  @Post('cad-analyses/:id/to-boq')
  toBoq(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(cadToBoqSchema)) body: CadToBoqInput) {
    return this.cad.toBoq(projectId, id, body);
  }
}
