import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommandsModule } from '../commands/commands.module';
import { Device, DeviceEvent } from '../database/entities';
import { SettingsModule } from '../settings/settings.module';
import {
  DeviceEventsAdminController,
  DeviceEventsController,
} from './events.controller';
import { EventsService } from './events.service';

/** Модуль подій апаратних помічників */
@Module({
  imports: [
    TypeOrmModule.forFeature([DeviceEvent, Device]),
    CommandsModule,
    SettingsModule,
  ],
  controllers: [DeviceEventsController, DeviceEventsAdminController],
  providers: [EventsService],
})
export class EventsModule {}
