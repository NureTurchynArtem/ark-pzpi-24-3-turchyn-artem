import {
  ForbiddenException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthUser } from '../auth/auth.types';
import { CommandsService, CommandView } from '../commands/commands.service';
import { CommandParameterValueDto } from '../commands/dto/create-command.dto';
import { message, translate } from '../common/i18n/i18n';
import { maskPersonalData } from '../common/utils/pii.util';
import {
  Action,
  Locale,
  RecognitionSource,
  RoleCode,
} from '../database/entities';
import { SettingsService } from '../settings/settings.service';
import { RecognizeIntentDto } from './dto/recognize-intent.dto';
import { matchByKeywords } from './keyword-matcher';
import { LlmClient } from './llm.client';

/** Відомості про розпізнавання запиту у відповіді API */
export interface RecognitionView {
  source: RecognitionSource;
  confidence: number;
  actionCode: string;
  maskedText: string | null;
  /** Чому не використано мовну модель (null, якщо використано) */
  fallbackReason: string | null;
}

/** Відповідь на запит: подробиці розпізнавання та створена команда */
export interface IntentView {
  recognition: RecognitionView;
  command: CommandView;
}

/** Розпізнана дія з параметрами */
interface RecognizedIntent {
  action: Action;
  parameters: CommandParameterValueDto[];
  confidence: number;
  source: RecognitionSource;
}

/**
 * Обробка намірів: текст запиту → маскування персональних даних → мовна
 * модель (або резервний алгоритм за ключовими словами) → перевірка
 * впевненості → типізована команда з оцінкою ризику
 */
@Injectable()
export class IntentsService {
  private readonly logger = new Logger(IntentsService.name);

  constructor(
    @InjectRepository(Action) private readonly actions: Repository<Action>,
    private readonly commandsService: CommandsService,
    private readonly settingsService: SettingsService,
    private readonly llmClient: LlmClient,
  ) {}

  /** Розпізнає запит і створює команду; повертає також ознаку створення */
  async recognize(
    dto: RecognizeIntentDto,
    user: AuthUser,
    locale: Locale,
  ): Promise<{ intent: IntentView; created: boolean }> {
    const existing = await this.commandsService.findByIdempotencyKey(
      dto.idempotencyKey,
      user,
    );
    if (existing) {
      return { intent: this.toView(existing, null), created: false };
    }
    const catalog = await this.loadCatalog(user.role);
    if (catalog.length === 0) {
      throw new ForbiddenException(message('intent.noActions'));
    }
    const maskedText = maskPersonalData(dto.text);
    const { intent, fallbackReason } = await this.match(
      maskedText,
      catalog,
      locale,
    );
    const minConfidence = await this.settingsService.get(
      'intent.minConfidence',
    );
    if (!intent || intent.confidence < minConfidence) {
      throw new UnprocessableEntityException(message('intent.notRecognized'));
    }
    const { command, created } = await this.commandsService.create(
      {
        sessionId: dto.sessionId,
        actionId: intent.action.id,
        idempotencyKey: dto.idempotencyKey,
        requestText: maskedText,
        parameters: intent.parameters,
      },
      user,
      { source: intent.source, confidence: intent.confidence },
    );
    return { intent: this.toView(command, fallbackReason), created };
  }

  /**
   * Розпізнає запит мовною моделлю; якщо модель вимкнена або недоступна —
   * резервним алгоритмом за ключовими словами. Відповідь моделі «поза
   * каталогом» остаточна і резервним алгоритмом не перевіряється.
   */
  private async match(
    text: string,
    catalog: Action[],
    locale: Locale,
  ): Promise<{
    intent: RecognizedIntent | null;
    fallbackReason: string | null;
  }> {
    let fallbackReason = translate('intent.llmDisabled', locale);
    if (await this.llmClient.isAvailable()) {
      try {
        const result = await this.llmClient.recognize(text, catalog);
        const action = catalog.find((item) => item.code === result.actionCode);
        const intent = action
          ? {
              action,
              parameters: result.parameters,
              confidence: result.confidence,
              source: RecognitionSource.LLM,
            }
          : null;
        return { intent, fallbackReason: null };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Keyword fallback is used: ${reason}`);
        fallbackReason = translate('intent.llmFailed', locale, {
          error: reason,
        });
      }
    }
    const keywordMatch = matchByKeywords(text, catalog);
    const intent = keywordMatch
      ? { ...keywordMatch, source: RecognitionSource.KEYWORDS }
      : null;
    return { intent, fallbackReason };
  }

  /** Доступні дії, дозволені ролі користувача, з параметрами та ключовими словами */
  private loadCatalog(role: RoleCode): Promise<Action[]> {
    return this.actions
      .createQueryBuilder('action')
      .innerJoin('action.roles', 'role', 'role.code = :role', { role })
      .leftJoinAndSelect('action.parameters', 'parameter')
      .leftJoinAndSelect('action.keywords', 'keyword')
      .where('action.isEnabled = true')
      .orderBy('action.id', 'ASC')
      .addOrderBy('parameter.id', 'ASC')
      .getMany();
  }

  private toView(
    command: CommandView,
    fallbackReason: string | null,
  ): IntentView {
    return {
      recognition: {
        source: command.recognitionSource,
        confidence: command.confidence,
        actionCode: command.action.code,
        maskedText: command.requestText,
        fallbackReason,
      },
      command,
    };
  }
}
