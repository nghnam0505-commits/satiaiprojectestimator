import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { AuditModule } from './audit/audit.module';
import { CustomersModule } from './customers/customers.module';
import { ProjectsModule } from './projects/projects.module';
import { DocumentsModule } from './documents/documents.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { MaterialsModule } from './materials/materials.module';
import { ImportsModule } from './imports/imports.module';
import { LibraryImportsModule } from './library-imports/library-imports.module';
import { BoqModule } from './boq/boq.module';
import { EstimatesModule } from './estimates/estimates.module';
import { ExportsModule } from './exports/exports.module';
import { QuotationsModule } from './quotations/quotations.module';
import { AiModule } from './ai/ai.module';
import { DesignModule } from './design/design.module';
import { CadModule } from './cad/cad.module';
import { AuthModule } from './auth/auth.module';
import { BackupModule } from './backup/backup.module';

@Module({
  imports: [PrismaModule, CommonModule, AuditModule, CustomersModule, ProjectsModule, DocumentsModule, DashboardModule, MaterialsModule, ImportsModule, LibraryImportsModule, BoqModule, EstimatesModule, ExportsModule, QuotationsModule, AiModule, DesignModule, CadModule, AuthModule, BackupModule],
  controllers: [HealthController],
})
export class AppModule {}
