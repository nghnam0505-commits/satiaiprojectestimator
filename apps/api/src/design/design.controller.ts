import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  designAiDraftSchema, designCreateSchema, designDecisionSchema, designRevisionSchema, designToBoqSchema, exportRequestSchema,
  type DesignAiDraftInput, type DesignDecisionInput, type DesignRevisionInput, type DesignToBoqInput, type ExportRequest,
} from '@sati/shared-types';
import { z } from 'zod';
import { UuidPipe } from '../common/uuid.pipe';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DesignService } from './design.service';
import { Perm } from '../auth/decorators';

const versionSchema = z.object({ expectedVersion: z.number().int().min(1) });

/** Phương án thiết kế (Module 05) + xuất 11.1 / 11.5 */
@Perm('design.read', 'design.write')
@Controller('projects/:projectId')
export class DesignController {
  constructor(private readonly design: DesignService) {}

  @Get('design-options')
  list(@Param('projectId', UuidPipe) projectId: string) {
    return this.design.list(projectId);
  }

  @Post('design-options')
  create(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(designCreateSchema)) body: { disciplineId: string; title: string }) {
    return this.design.create(projectId, body);
  }

  @Perm(['design.write', 'ai.use'])
  @Post('design-options/ai-draft')
  aiDraft(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(designAiDraftSchema)) body: DesignAiDraftInput) {
    return this.design.aiDraft(projectId, body);
  }

  @Get('design-options/:id')
  get(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string) {
    return this.design.get(projectId, id);
  }

  @Put('design-options/:id')
  revise(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(designRevisionSchema)) body: DesignRevisionInput) {
    return this.design.revise(projectId, id, body);
  }

  @Post('design-options/:id/submit')
  submit(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(versionSchema)) body: { expectedVersion: number }) {
    return this.design.submit(projectId, id, body.expectedVersion);
  }

  @Perm('design.approve')
  @Post('design-options/:id/decision')
  decide(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(designDecisionSchema)) body: DesignDecisionInput) {
    return this.design.decide(projectId, id, body);
  }

  @Perm(['design.write', 'boq.write'])
  @Post('design-options/:id/to-boq')
  toBoq(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(designToBoqSchema)) body: DesignToBoqInput) {
    return this.design.toBoq(projectId, id, body);
  }

  @Delete('design-options/:id')
  remove(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Query('confirm') confirm?: string) {
    return this.design.remove(projectId, id, confirm === 'true');
  }

  @Perm('design.read')
  @Post('design-options/:id/export')
  exportProposal(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(exportRequestSchema)) body: ExportRequest) {
    return this.design.exportTechnicalProposal(projectId, id, body.format, body.revisionNo);
  }

  @Perm('design.read')
  @Post('construction-plan/export')
  exportPlan(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(exportRequestSchema)) body: ExportRequest) {
    return this.design.exportConstructionPlan(projectId, body.format);
  }
}
