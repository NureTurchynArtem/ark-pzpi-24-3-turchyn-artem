import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { SystemSetting } from '../database/entities';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

/** Модуль системних налаштувань; SettingsService використовують інші модулі */
@Module({
  imports: [TypeOrmModule.forFeature([SystemSetting]), AuditModule],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
