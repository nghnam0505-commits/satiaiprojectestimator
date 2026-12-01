import { Module } from '@nestjs/common';
import { EstimatesController, EstimatesListController, RatesNormsController } from './estimates.controller';
import { EstimatesService } from './estimates.service';
import { RatesNormsService } from './rates-norms.service';

@Module({
  controllers: [RatesNormsController, EstimatesListController, EstimatesController],
  providers: [EstimatesService, RatesNormsService],
  exports: [EstimatesService],
})
export class EstimatesModule {}
