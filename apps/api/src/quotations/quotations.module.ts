import { Module } from '@nestjs/common';
import { ExportsModule } from '../exports/exports.module';
import { QuotationsController } from './quotations.controller';
import { QuotationsService } from './quotations.service';

@Module({ imports: [ExportsModule], controllers: [QuotationsController], providers: [QuotationsService] })
export class QuotationsModule {}
