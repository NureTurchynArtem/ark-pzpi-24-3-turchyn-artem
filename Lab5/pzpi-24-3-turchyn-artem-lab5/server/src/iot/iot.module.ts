import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommandsModule } from '../commands/commands.module';
import { Action, Device, Session, User } from '../database/entities';
import { SettingsModule } from '../settings/settings.module';
import { IotController } from './iot.controller';
import { IotService } from './iot.service';

/** Модуль синхронізації стану, конфігурації та телеметрії IoT-клієнта */
@Module({
  imports: [
    TypeOrmModule.forFeature([Device, User, Action, Session]),
    CommandsModule,
    SettingsModule,
  ],
  controllers: [IotController],
  providers: [IotService],
})
export class IotModule {}
