import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import * as path from 'node:path';
import { loadEnv } from '../config/env';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { StorageService } from './storage.service';

@Module({
  imports: [
    MulterModule.registerAsync({
      useFactory: () => {
        const env = loadEnv();
        return {
          dest: path.join(env.storageRootAbs, 'temp'),
          limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
        };
      },
    }),
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService, StorageService],
  exports: [StorageService, DocumentsService],
})
export class DocumentsModule {}
