import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { message } from '../common/i18n/i18n';
import { SystemSetting } from '../database/entities';
import {
  getSettingRule,
  isSettingKey,
  SETTING_DEFINITIONS,
  SettingKey,
  SettingValues,
} from './settings.definitions';

/** Подання налаштування у відповідях API */
export interface SettingView {
  key: SettingKey;
  value: unknown;
  defaultValue: unknown;
  isDefault: boolean;
  updatedAt: Date | null;
  updatedBy: number | null;
}

/**
 * Системні налаштування бізнес-логіки. Значення читаються часто (під час кожної
 * оцінки ризику), тому зберігаються в пам'яті й оновлюються після змін.
 */
@Injectable()
export class SettingsService {
  private cache: Map<string, SystemSetting> | null = null;

  constructor(
    @InjectRepository(SystemSetting)
    private readonly settings: Repository<SystemSetting>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  /** Повертає поточне значення налаштування (змінене або за замовчуванням) */
  async get<K extends SettingKey>(key: K): Promise<SettingValues[K]> {
    const stored = (await this.load()).get(key);
    const value = stored ? stored.value : SETTING_DEFINITIONS[key].defaultValue;
    return value as SettingValues[K];
  }

  /** Повертає всі налаштування разом зі значеннями за замовчуванням */
  async findAll(): Promise<SettingView[]> {
    const stored = await this.load();
    const keys = Object.keys(SETTING_DEFINITIONS) as SettingKey[];
    return keys.map((key) => {
      const row = stored.get(key);
      const { defaultValue } = getSettingRule(key);
      return {
        key,
        value: row ? row.value : defaultValue,
        defaultValue,
        isDefault: !row,
        updatedAt: row?.updatedAt ?? null,
        updatedBy: row?.updatedBy ?? null,
      };
    });
  }

  /** Повертає поточні значення всіх налаштувань (для експорту) */
  async getValues(): Promise<Record<string, unknown>> {
    const views = await this.findAll();
    return Object.fromEntries(views.map((view) => [view.key, view.value]));
  }

  /**
   * Повертає версію вказаних налаштувань — час останньої зміни (мс UNIX) або
   * 0, якщо всі вони мають значення за замовчуванням
   */
  async getVersion(keys: SettingKey[]): Promise<number> {
    const stored = await this.load();
    return Math.max(
      0,
      ...keys.map((key) => stored.get(key)?.updatedAt.getTime() ?? 0),
    );
  }

  /** Змінює налаштування після перевірки значення та записує зміну в аудит */
  async update(
    key: string,
    value: unknown,
    actor: AuthUser,
  ): Promise<SettingView> {
    this.assertValid(key, value);
    await this.dataSource.transaction(async (manager) => {
      await this.save(manager, key, value, actor.id);
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'SETTING_UPDATED',
        entityType: 'Setting',
        details: `${key} = ${JSON.stringify(value)}`.slice(0, 500),
      });
    });
    this.invalidate();
    const views = await this.findAll();
    return views.find((view) => view.key === key) as SettingView;
  }

  /**
   * Перевіряє, що ключ відомий, а значення відповідає правилам налаштування;
   * інакше кидає 404 або 400
   */
  assertValid(key: string, value: unknown): asserts key is SettingKey {
    if (!isSettingKey(key)) {
      throw new NotFoundException(message('setting.unknown', { key }));
    }
    const error = getSettingRule(key).validate(value, key);
    if (error) {
      throw new BadRequestException(error);
    }
  }

  /** Зберігає значення в межах транзакції викликаючого сервісу */
  async save(
    manager: EntityManager,
    key: SettingKey,
    value: unknown,
    userId: number,
  ): Promise<void> {
    await manager.upsert(
      SystemSetting,
      {
        key,
        value: value as SystemSetting['value'],
        updatedBy: userId,
        updatedAt: new Date(),
      },
      ['key'],
    );
  }

  /**
   * Скидає збережені в пам'яті значення (після змін, імпорту або відновлення
   * з резервної копії)
   */
  invalidate(): void {
    this.cache = null;
  }

  private async load(): Promise<Map<string, SystemSetting>> {
    if (!this.cache) {
      const rows = await this.settings.find();
      this.cache = new Map(rows.map((row) => [row.key, row]));
    }
    return this.cache;
  }
}
