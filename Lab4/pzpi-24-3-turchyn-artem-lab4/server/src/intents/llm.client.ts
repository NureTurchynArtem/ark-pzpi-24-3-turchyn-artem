import { Injectable } from '@nestjs/common';
import { CommandParameterValueDto } from '../commands/dto/create-command.dto';
import { UNIT_CODES } from '../common/units/units';
import { appConfig } from '../config/app.config';
import { Action } from '../database/entities';
import { SettingsService } from '../settings/settings.service';

/** Значення actionCode, яким модель позначає запит поза каталогом */
const NO_ACTION = 'NONE';

/**
 * Інструкція для моделі. Модель лише обирає дію з каталогу та заповнює
 * параметри; перевірку параметрів і прав виконує сервер.
 */
const SYSTEM_PROMPT = [
  'You convert a short spoken request of a company employee (Ukrainian or English)',
  'into exactly one command from the catalog of allowed actions below.',
  'Rules:',
  '- Use only action codes and parameter codes from the catalog. Never invent actions.',
  `- If the request does not clearly match one action, return actionCode "${NO_ACTION}" and an empty parameters list.`,
  '- Return every parameter value as a string. Convert number words to digits ("дванадцять" -> "12").',
  `- If the user names a unit that differs from the parameter unit, return the number as spoken and the unit code (one of: ${UNIT_CODES.join(', ')}); otherwise unit is null.`,
  '- confidence is your probability from 0 to 1 that the action and all values are correct.',
  '- Personal data is masked as [EMAIL], [PHONE], [CARD] or [IBAN]; never try to restore it.',
  'Catalog (JSON):',
].join('\n');

/** Команда, яку повернула мовна модель (перевірена за структурою) */
export interface LlmIntent {
  actionCode: string | null;
  parameters: CommandParameterValueDto[];
  confidence: number;
}

/** Частина відповіді OpenAI-сумісного API, яка використовується клієнтом */
interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
}

/**
 * Клієнт великої мовної моделі через OpenAI-сумісне API (Groq, OpenAI,
 * Ollama тощо). Використовується структурований вивід за JSON-схемою, у якій
 * перелік дозволених кодів дій обмежено каталогом користувача.
 */
@Injectable()
export class LlmClient {
  constructor(private readonly settingsService: SettingsService) {}

  /** Чи можна звертатися до моделі: увімкнено в налаштуваннях і задано ключ */
  async isAvailable(): Promise<boolean> {
    const settings = await this.settingsService.get('llm');
    return settings.enabled && appConfig.llm.apiKey.length > 0;
  }

  /**
   * Перетворює текст запиту на команду з каталогу. Кидає помилку, якщо модель
   * недоступна, не вклалася в тайм-аут або повернула некоректну відповідь.
   */
  async recognize(text: string, catalog: Action[]): Promise<LlmIntent> {
    const settings = await this.settingsService.get('llm');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), settings.timeoutMs);
    try {
      const response = await fetch(
        `${appConfig.llm.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${appConfig.llm.apiKey}`,
          },
          body: JSON.stringify(
            this.buildRequest(text, catalog, settings.model),
          ),
          signal: controller.signal,
        },
      );
      if (!response.ok) {
        throw new Error(`LLM API responded with HTTP ${response.status}`);
      }
      const data = (await response.json()) as ChatCompletionResponse;
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('LLM API returned an empty response');
      }
      return this.parseIntent(JSON.parse(content), catalog);
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(`LLM API timeout (${settings.timeoutMs} ms)`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Формує запит chat/completions зі схемою структурованого виводу */
  private buildRequest(text: string, catalog: Action[], model: string): object {
    const description = catalog.map((action) => ({
      code: action.code,
      nameUk: action.nameUk,
      nameEn: action.nameEn,
      keywords: action.keywords.map((item) => item.keyword),
      parameters: action.parameters.map((parameter) => ({
        code: parameter.code,
        nameUk: parameter.nameUk,
        nameEn: parameter.nameEn,
        type: parameter.type,
        unit: parameter.unit,
        min: parameter.minValue,
        max: parameter.maxValue,
        required: parameter.isRequired,
      })),
    }));
    return {
      model,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content: `${SYSTEM_PROMPT}\n${JSON.stringify(description)}`,
        },
        { role: 'user', content: text },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'command',
          strict: true,
          schema: this.buildSchema(catalog),
        },
      },
    };
  }

  /**
   * JSON-схема відповіді: код дії обмежено переліком дозволених кодів, тому
   * модель не може «вигадати» нову дію
   */
  private buildSchema(catalog: Action[]): object {
    const parameterCodes = [
      ...new Set(
        catalog.flatMap((action) =>
          action.parameters.map((parameter) => parameter.code),
        ),
      ),
    ];
    return {
      type: 'object',
      additionalProperties: false,
      required: ['actionCode', 'parameters', 'confidence'],
      properties: {
        actionCode: {
          type: 'string',
          enum: [...catalog.map((action) => action.code), NO_ACTION],
        },
        parameters: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['code', 'value', 'unit'],
            properties: {
              code:
                parameterCodes.length > 0
                  ? { type: 'string', enum: parameterCodes }
                  : { type: 'string' },
              value: { type: 'string' },
              unit: { type: ['string', 'null'] },
            },
          },
        },
        confidence: { type: 'number' },
      },
    };
  }

  /** Перевіряє структуру відповіді моделі та нормалізує значення */
  private parseIntent(raw: unknown, catalog: Action[]): LlmIntent {
    if (
      !isRecord(raw) ||
      typeof raw.actionCode !== 'string' ||
      !Array.isArray(raw.parameters) ||
      typeof raw.confidence !== 'number'
    ) {
      throw new Error('LLM API returned an unexpected structure');
    }
    const actionCode = raw.actionCode === NO_ACTION ? null : raw.actionCode;
    if (actionCode && !catalog.some((action) => action.code === actionCode)) {
      throw new Error(`LLM API returned an unknown action ${actionCode}`);
    }
    const parameters = raw.parameters.filter(isRecord).map((item) => ({
      code: String(item.code),
      value: String(item.value),
      // Одиниці, які не можна перетворити (pcs, min), відкидаються
      unit:
        typeof item.unit === 'string' && UNIT_CODES.includes(item.unit)
          ? item.unit
          : undefined,
    }));
    return {
      actionCode,
      parameters,
      confidence: Math.min(Math.max(raw.confidence, 0), 1),
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
