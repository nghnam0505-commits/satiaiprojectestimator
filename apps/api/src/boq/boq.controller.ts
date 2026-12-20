import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put } from '@nestjs/common';
import {
  boqApproveSchema, boqCategoryRenameSchema, boqCategorySchema, boqFromImportSchema, boqItemIdsSchema,
  boqItemPatchSchema, boqItemSchema, boqPasteSchema, boqRevisionSchema, boqSheetCreateSchema, boqUnlockSchema,
  disciplineSchema,
  type BoqCategoryInput, type BoqFromImportInput, type BoqItemInput, type BoqItemPatchInput, type BoqPasteInput,
  type DisciplineInput,
} from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { BoqService } from './boq.service';
import { Perm } from '../auth/decorators';

@Perm('project.read', 'boq.write')
@Controller()
export class DisciplinesController {
  constructor(private readonly service: BoqService) {}

  @Get('disciplines')
  list() {
    return this.service.disciplines();
  }

  @Post('disciplines')
  create(@Body(new ZodValidationPipe(disciplineSchema)) body: DisciplineInput) {
    return this.service.createDiscipline(body);
  }

  @Perm('boq.read')
  @Get('boq')
  sheets() {
    return this.service.listSheets();
  }
}

@Perm('boq.read', 'boq.write')
@Controller('projects/:projectId/boq')
export class BoqController {
  constructor(private readonly service: BoqService) {}

  @Get()
  get(@Param('projectId', UuidPipe) projectId: string) {
    return this.service.getSheet(projectId);
  }

  @Post()
  create(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqSheetCreateSchema)) body: { name?: string }) {
    return this.service.createSheet(projectId, body.name);
  }

  @Post('categories')
  createCategory(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqCategorySchema)) body: BoqCategoryInput) {
    return this.service.createCategory(projectId, body);
  }

  @Put('categories/:id')
  renameCategory(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('id', UuidPipe) id: string,
    @Body(new ZodValidationPipe(boqCategoryRenameSchema)) body: { name: string },
  ) {
    return this.service.renameCategory(projectId, id, body.name);
  }

  @Delete('categories/:id')
  deleteCategory(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string) {
    return this.service.deleteCategory(projectId, id);
  }

  @Post('items')
  createItem(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqItemSchema)) body: BoqItemInput) {
    return this.service.createItem(projectId, body);
  }

  @Put('items/:id')
  updateItem(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('id', UuidPipe) id: string,
    @Body(new ZodValidationPipe(boqItemSchema)) body: BoqItemInput,
  ) {
    return this.service.updateItem(projectId, id, body);
  }

  /** Sửa nhanh một ô trên bảng (kiểu Excel). Cần `expectedUpdatedAt` để chống ghi đè. */
  @Patch('items/:id')
  patchItem(
    @Param('projectId', UuidPipe) projectId: string,
    @Param('id', UuidPipe) id: string,
    @Body(new ZodValidationPipe(boqItemPatchSchema)) body: BoqItemPatchInput,
  ) {
    return this.service.patchItem(projectId, id, body);
  }

  /** Xóa nhiều dòng (xóa mềm). Giao diện phải hỏi xác nhận trước khi gọi. */
  @Post('items/delete')
  deleteItems(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqItemIdsSchema)) body: { itemIds: string[] }) {
    return this.service.deleteItems(projectId, body.itemIds);
  }

  @Get('items/:id/history')
  history(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string) {
    return this.service.itemHistory(projectId, id);
  }

  @Post('paste')
  paste(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqPasteSchema)) body: BoqPasteInput) {
    return this.service.paste(projectId, body);
  }

  @Post('refresh-costs')
  refreshCosts(@Param('projectId', UuidPipe) projectId: string) {
    return this.service.refreshLibraryCosts(projectId);
  }

  @Perm('boq.approve')
  @Post('approve')
  approve(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqApproveSchema)) body: { itemIds: string[]; note?: string }) {
    return this.service.approve(projectId, body.itemIds, body.note);
  }

  @Perm('boq.approve')
  @Post('unlock')
  unlock(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqUnlockSchema)) body: { itemIds: string[]; reason: string }) {
    return this.service.unlock(projectId, body.itemIds, body.reason);
  }

  @Post('revisions')
  createRevision(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqRevisionSchema)) body: { note?: string }) {
    return this.service.createRevision(projectId, body.note);
  }

  @Get('revisions/:no')
  revision(@Param('projectId', UuidPipe) projectId: string, @Param('no', ParseIntPipe) no: number) {
    return this.service.getRevision(projectId, no);
  }

  @Post('from-import')
  fromImport(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(boqFromImportSchema)) body: BoqFromImportInput) {
    return this.service.fromImport(projectId, body);
  }
}
