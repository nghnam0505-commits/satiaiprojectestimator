import { Module } from '@nestjs/common';
import { MaterialsModule } from '../materials/materials.module';
import { LIBRARY_IMPORT_CONTROLLERS } from './library-imports.controller';
import { LibraryImportsService } from './library-imports.service';

@Module({
  imports: [MaterialsModule],
  controllers: LIBRARY_IMPORT_CONTROLLERS,
  providers: [LibraryImportsService],
})
export class LibraryImportsModule {}
