import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { Action, Certificate, Role } from '../database/entities';
import { SettingsModule } from '../settings/settings.module';
import { BackupsController } from './backups.controller';
import { BackupsService } from './backups.service';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { SystemStatusController } from './system-status.controller';
import { SystemStatusService } from './system-status.service';
import { TransferController } from './transfer.controller';
import { TransferService } from './transfer.service';

/**
 * Модуль адміністрування: резервні копії, експорт та імпорт даних і
 * налаштувань, сертифікати, моніторинг стану системи
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Action, Role, Certificate]),
    AuditModule,
    SettingsModule,
  ],
  controllers: [
    BackupsController,
    TransferController,
    CertificatesController,
    SystemStatusController,
  ],
  providers: [
    BackupsService,
    TransferService,
    CertificatesService,
    SystemStatusService,
  ],
})
export class AdminModule {}
