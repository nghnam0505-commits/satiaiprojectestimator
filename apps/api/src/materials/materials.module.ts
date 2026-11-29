import { Module } from '@nestjs/common';
import { CatalogController, MaterialsController, QuotesController, SuppliersController } from './materials.controller';
import { CatalogService } from './catalog.service';
import { MaterialsService } from './materials.service';
import { SuppliersService } from './suppliers.service';
import { QuotesService } from './quotes.service';

@Module({
  controllers: [CatalogController, MaterialsController, SuppliersController, QuotesController],
  providers: [CatalogService, MaterialsService, SuppliersService, QuotesService],
  exports: [CatalogService, MaterialsService, SuppliersService, QuotesService],
})
export class MaterialsModule {}
