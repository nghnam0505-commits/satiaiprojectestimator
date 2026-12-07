import { Module } from '@nestjs/common';
import { BoqModule } from '../boq/boq.module';
import { DocumentsModule } from '../documents/documents.module';
import { AiAssistantService } from './ai-assistant.service';
import { AiConfigService } from './ai-config.service';
import { AiAssistantController, AiConfigController } from './ai.controller';
import { AiGatewayService } from './ai-gateway.service';
import { CryptoService } from './crypto.service';

@Module({
  imports: [DocumentsModule, BoqModule],
  controllers: [AiConfigController, AiAssistantController],
  providers: [CryptoService, AiConfigService, AiGatewayService, AiAssistantService],
  exports: [AiAssistantService],
})
export class AiModule {}
