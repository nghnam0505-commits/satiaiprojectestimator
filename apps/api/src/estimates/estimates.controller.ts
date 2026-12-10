import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import {
  estimateApprovalSchema, estimateRevisionSchema, estimateSettingsSchema, lineOverrideSchema, marginRuleSchema, normConfirmSchema, normSchema, laborRateSchema, type LaborRateInput,
  projectCostSchema, taxRateSchema, taxRuleSchema,
  type EstimateSettingsInput, type LineOverrideInput, type NormInput, type ProjectCostInput, type TaxRateInput,
} from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { EstimatesService } from './estimates.service';
import { RatesNormsService } from './rates-norms.service';
import { Perm } from '../auth/decorators';

@Perm('cost.read', 'library.write')
@Controller()
export class RatesNormsController {
  constructor(private readonly service: RatesNormsService) {}

  @Get('tax-rates')
  taxRates(@Query('includeInactive') includeInactive?: string) {
    return this.service.taxRates(includeInactive === 'true');
  }

  @Post('tax-rates')
  createTaxRate(@Body(new ZodValidationPipe(taxRateSchema)) body: TaxRateInput) {
    return this.service.createTaxRate(body);
  }

  @Put('tax-rates/:id')
  updateTaxRate(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(taxRateSchema)) body: TaxRateInput) {
    return this.service.updateTaxRate(id, body);
  }

  @Perm('boq.read')
  @Get('norms')
  norms(@Query('includeInactive') includeInactive?: string, @Query('confirmedOnly') confirmedOnly?: string) {
    return this.service.norms({ includeInactive: includeInactive === 'true', confirmedOnly: confirmedOnly === 'true' });
  }

  @Post('norms')
  createNorm(@Body(new ZodValidationPipe(normSchema)) body: NormInput) {
    return this.service.createNorm(body);
  }

  @Post('norms/:id/new-version')
  newVersion(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(normSchema)) body: NormInput) {
    return this.service.newNormVersion(id, body);
  }

  @Perm('library.confirm')
  @Post('norms/:id/confirm')
  confirm(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(normConfirmSchema)) body: { confirmedBy: string }) {
    return this.service.confirmNorm(id, body.confirmedBy);
  }

  @Post('norms/:id/deactivate')
  deactivate(@Param('id', UuidPipe) id: string) {
    return this.service.setNormActive(id, false);
  }

  @Perm('boq.read')
  @Get('labor-rates')
  laborRates(@Query('includeInactive') includeInactive?: string, @Query('confirmedOnly') confirmedOnly?: string) {
    return this.service.laborRates({ includeInactive: includeInactive === 'true', confirmedOnly: confirmedOnly === 'true' });
  }

  @Post('labor-rates')
  createLaborRate(@Body(new ZodValidationPipe(laborRateSchema)) body: LaborRateInput) {
    return this.service.createLaborRate(body);
  }

  @Post('labor-rates/:id/new-version')
  newLaborRateVersion(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(laborRateSchema)) body: LaborRateInput) {
    return this.service.newLaborRateVersion(id, body);
  }

  @Perm('library.confirm')
  @Post('labor-rates/:id/confirm')
  confirmLaborRate(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(normConfirmSchema)) body: { confirmedBy: string }) {
    return this.service.confirmLaborRate(id, body.confirmedBy);
  }

  @Post('labor-rates/:id/deactivate')
  deactivateLaborRate(@Param('id', UuidPipe) id: string) {
    return this.service.deactivateLaborRate(id);
  }
}

@Perm('cost.read')
@Controller()
export class EstimatesListController {
  constructor(private readonly service: EstimatesService) {}

  /** Danh sách dự toán – dùng cho trang Dự toán và Phân tích lợi nhuận. */
  @Get('estimates')
  list() {
    return this.service.list();
  }
}

@Perm('cost.read', 'cost.write')
@Controller('projects/:projectId/estimate')
export class EstimatesController {
  constructor(private readonly service: EstimatesService) {}

  @Get()
  get(@Param('projectId', UuidPipe) projectId: string) {
    return this.service.get(projectId);
  }

  @Post()
  create(@Param('projectId', UuidPipe) projectId: string) {
    return this.service.create(projectId);
  }

  /** Bản dành cho khách hàng – không chứa giá vốn, chi phí, lợi nhuận. */
  @Get('customer')
  customer(@Param('projectId', UuidPipe) projectId: string) {
    return this.service.customerView(projectId);
  }

  @Put('settings')
  settings(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(estimateSettingsSchema)) body: EstimateSettingsInput) {
    return this.service.updateSettings(projectId, body);
  }

  @Post('costs')
  createCost(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(projectCostSchema)) body: ProjectCostInput) {
    return this.service.createCost(projectId, body);
  }

  @Put('costs/:id')
  updateCost(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(projectCostSchema)) body: ProjectCostInput) {
    return this.service.updateCost(projectId, id, body);
  }

  @Delete('costs/:id')
  deleteCost(@Param('projectId', UuidPipe) projectId: string, @Param('id', UuidPipe) id: string) {
    return this.service.deleteCost(projectId, id);
  }

  @Put('margin-rules')
  marginRule(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(marginRuleSchema)) body: { scope: 'DISCIPLINE' | 'CATEGORY'; targetId: string; margin: string | null }) {
    return this.service.setMarginRule(projectId, body);
  }

  @Put('tax-rules')
  taxRule(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(taxRuleSchema)) body: { scope: 'ITEM_TYPE' | 'DISCIPLINE' | 'CATEGORY'; targetKey: string; taxRateId: string | null }) {
    return this.service.setTaxRule(projectId, body);
  }

  @Put('lines')
  line(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(lineOverrideSchema)) body: LineOverrideInput) {
    return this.service.setLineOverride(projectId, body);
  }

  @Post('revisions')
  createRevision(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(estimateRevisionSchema)) body: { note?: string }) {
    return this.service.createRevision(projectId, body.note);
  }

  @Get('revisions/:no')
  revision(@Param('projectId', UuidPipe) projectId: string, @Param('no', ParseIntPipe) no: number) {
    return this.service.getRevision(projectId, no);
  }

  @Perm('estimate.approve')
  @Post('approvals')
  approve(@Param('projectId', UuidPipe) projectId: string, @Body(new ZodValidationPipe(estimateApprovalSchema)) body: { revisionNo: number; action: 'APPROVE' | 'REJECT'; note?: string }) {
    return this.service.approve(projectId, body);
  }
}
