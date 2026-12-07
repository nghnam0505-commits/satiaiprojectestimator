import { Module } from '@nestjs/common';
import { BoqController, DisciplinesController } from './boq.controller';
import { BoqService } from './boq.service';

@Module({
  controllers: [DisciplinesController, BoqController],
  providers: [BoqService],
  exports: [BoqService],
})
export class BoqModule {}
