import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  projectListQuerySchema, projectSchema, projectStatusChangeSchema,
  type ProjectInput, type ProjectListQuery, type ProjectStatusChangeInput,
} from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { ProjectsService } from './projects.service';
import { Perm } from '../auth/decorators';

@Perm('project.read', 'project.write')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(projectListQuerySchema)) q: ProjectListQuery) {
    return this.service.list(q);
  }

  @Get('filter-options')
  filterOptions() {
    return this.service.filterOptions();
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.service.get(id);
  }

  @Get(':id/history')
  history(@Param('id', UuidPipe) id: string) {
    return this.service.history(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(projectSchema)) body: ProjectInput) {
    return this.service.create(body);
  }

  @Put(':id')
  update(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(projectSchema)) body: ProjectInput) {
    return this.service.update(id, body);
  }

  @Perm('project.status')
  @Post(':id/status')
  changeStatus(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(projectStatusChangeSchema)) body: ProjectStatusChangeInput) {
    return this.service.changeStatus(id, body);
  }

  @Perm('project.delete')
  @Delete(':id')
  remove(@Param('id', UuidPipe) id: string, @Query('confirmCode') confirmCode?: string) {
    return this.service.remove(id, confirmCode);
  }
}
