import { Module } from '@nestjs/common';
import { BoqModule } from '../boq/boq.module';
import { DocumentsModule } from '../documents/documents.module';
import { CadController } from './cad.controller';
import { CadService } from './cad.service';

@Module({
  imports: [BoqModule, DocumentsModule],
  controllers: [CadController],
  providers: [CadService],
})
export class CadModule {}
