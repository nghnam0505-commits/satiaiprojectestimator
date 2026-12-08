import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { BoqModule } from '../boq/boq.module';
import { ExportsModule } from '../exports/exports.module';
import { DesignController } from './design.controller';
import { DesignService } from './design.service';

@Module({
  imports: [AiModule, BoqModule, ExportsModule],
  controllers: [DesignController],
  providers: [DesignService],
})
export class DesignModule {}
