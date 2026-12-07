import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import * as path from 'node:path';
import { BoqModule } from '../boq/boq.module';
import { loadEnv } from '../config/env';
import { DocumentsModule } from '../documents/documents.module';
import { CompanyService } from './company.service';
import { CompanyController, ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';

@Module({
  imports: [
    DocumentsModule, BoqModule,
    MulterModule.registerAsync({ useFactory: () => ({ dest: path.join(loadEnv().storageRootAbs, 'temp'), limits: { fileSize: 2 * 1024 * 1024 + 1, files: 1 } }) }),
  ],
  controllers: [CompanyController, ExportsController],
  providers: [CompanyService, ExportsService],
  exports: [CompanyService, ExportsService],
})
export class ExportsModule {}
