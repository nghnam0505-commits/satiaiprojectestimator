import { Controller, Get, Query } from '@nestjs/common';
import { projectListQuerySchema, type ProjectListQuery } from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DashboardService } from './dashboard.service';
import { Perm } from '../auth/decorators';

@Perm('project.read')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get()
  summary(@Query(new ZodValidationPipe(projectListQuerySchema)) q: ProjectListQuery) {
    return this.service.summary(q);
  }
}
