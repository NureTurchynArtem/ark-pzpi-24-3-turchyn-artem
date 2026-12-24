import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Action,
  Command,
  CommandParameter,
  Session,
  User,
} from '../database/entities';
import { SettingsModule } from '../settings/settings.module';
import { CommandsController } from './commands.controller';
import { CommandsService } from './commands.service';
import { RiskService } from './risk.service';

/**
 * Модуль журналу команд і бізнес-логіки підтвердження; CommandsService
 * використовують модулі розпізнавання запитів і подій пристроїв
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Command,
      CommandParameter,
      Session,
      Action,
      User,
    ]),
    SettingsModule,
  ],
  controllers: [CommandsController],
  providers: [CommandsService, RiskService],
  exports: [CommandsService],
})
export class CommandsModule {}
