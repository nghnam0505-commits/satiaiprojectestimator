import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  materialCategorySchema, materialListQuerySchema, materialSchema, priceReferenceSchema, quoteVoidSchema,
  supplierQuoteSchema, supplierSchema, unitSchema,
  type MaterialCategoryInput, type MaterialInput, type MaterialListQueryInput, type PriceReferenceInput,
  type SupplierInput, type SupplierQuoteInput,
} from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { CatalogService } from './catalog.service';
import { MaterialsService } from './materials.service';
import { SuppliersService } from './suppliers.service';
import { QuotesService } from './quotes.service';
import { Perm } from '../auth/decorators';

@Perm('project.read', 'material.write')
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('units')
  units() {
    return this.catalog.units();
  }

  @Post('units')
  createUnit(@Body(new ZodValidationPipe(unitSchema)) body: { name: string }) {
    return this.catalog.createUnit(body.name);
  }

  @Get('material-categories')
  categories() {
    return this.catalog.categories();
  }

  @Post('material-categories')
  createCategory(@Body(new ZodValidationPipe(materialCategorySchema)) body: MaterialCategoryInput) {
    return this.catalog.createCategory(body);
  }
}

@Perm('material.read', 'material.write')
@Controller('materials')
export class MaterialsController {
  constructor(private readonly service: MaterialsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(materialListQuerySchema)) q: MaterialListQueryInput) {
    return this.service.list(q);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.service.get(id);
  }

  @Get(':id/supplier-comparison')
  compare(@Param('id', UuidPipe) id: string) {
    return this.service.compareSuppliers(id);
  }

  /** `?confirmDuplicate=true` để vẫn tạo khi hệ thống phát hiện vật tư trùng tên. */
  @Post()
  create(@Body(new ZodValidationPipe(materialSchema)) body: MaterialInput, @Query('confirmDuplicate') confirm?: string) {
    return this.service.create(body, { confirmDuplicate: confirm === 'true' });
  }

  @Put(':id')
  update(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(materialSchema)) body: MaterialInput) {
    return this.service.update(id, body);
  }

  @Post(':id/deactivate')
  deactivate(@Param('id', UuidPipe) id: string) {
    return this.service.deactivate(id);
  }

  @Post(':id/price-references')
  addReference(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(priceReferenceSchema)) body: PriceReferenceInput) {
    return this.service.addPriceReference(id, body);
  }
}

@Perm('material.read', 'material.write')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Get()
  list(@Query('search') search?: string, @Query('includeInactive') inactive?: string) {
    return this.service.list(search, inactive === 'true');
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.service.get(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(supplierSchema)) body: SupplierInput) {
    return this.service.create(body);
  }

  @Put(':id')
  update(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(supplierSchema)) body: SupplierInput) {
    return this.service.update(id, body);
  }
}

@Perm('material.read', 'material.write')
@Controller('supplier-quotes')
export class QuotesController {
  constructor(private readonly service: QuotesService) {}

  /** Tính thử giá vốn, không lưu. */
  @Post('preview')
  preview(@Body(new ZodValidationPipe(supplierQuoteSchema)) body: SupplierQuoteInput) {
    return this.service.preview(body);
  }

  @Post()
  create(@Body(new ZodValidationPipe(supplierQuoteSchema)) body: SupplierQuoteInput) {
    return this.service.create(body);
  }

  @Post(':id/void')
  void(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(quoteVoidSchema)) body: { reason: string }) {
    return this.service.void(id, body.reason);
  }
}
