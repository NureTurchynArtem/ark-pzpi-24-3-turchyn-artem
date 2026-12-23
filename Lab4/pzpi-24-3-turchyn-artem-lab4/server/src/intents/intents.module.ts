import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommandsModule } from '../commands/commands.module';
import { Action } from '../database/entities';
import { SettingsModule } from '../settings/settings.module';
import { IntentsController } from './intents.controller';
import { IntentsService } from './intents.service';
import { LlmClient } from './llm.client';

/** Модуль обробки намірів: перетворення тексту запиту на типізовану команду */
@Module({
  imports: [TypeOrmModule.forFeature([Action]), CommandsModule, SettingsModule],
  controllers: [IntentsController],
  providers: [IntentsService, LlmClient],
})
export class IntentsModule {}
