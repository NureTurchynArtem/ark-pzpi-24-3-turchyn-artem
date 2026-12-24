import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { CommandsService } from '../commands/commands.service';
import { message } from '../common/i18n/i18n';
import { median } from '../common/utils/stats.util';
import {
  Action,
  ActionParameter,
  CommandStatus,
  ConfirmationMode,
  Device,
  DeviceTelemetry,
  Locale,
  ParameterType,
  RiskLevel,
  Session,
  User,
} from '../database/entities';
import { SettingKey } from '../settings/settings.definitions';
import { SettingsService } from '../settings/settings.service';
import { DeviceTelemetryDto } from './dto/device-telemetry.dto';
import { RunQuickActionDto } from './dto/run-quick-action.dto';

/** Максимальна кількість швидких дій у меню енкодера пристрою */
const MAX_QUICK_ACTIONS = 6;
/** Кількість останніх виконаних команд для значення за замовчуванням */
const DEFAULT_VALUE_HISTORY = 50;
/** Діапазон, у межах якого дробове значення змінюється з кроком 0,1 */
const FINE_STEP_MAX_VALUE = 100;

/** Налаштування, які пристрій отримує від сервера */
const DEVICE_SETTING_KEYS: SettingKey[] = [
  'confirmation.holdMs',
  'confirmation.ttlSeconds',
  'device.defaults',
];

/** Відомості про активну команду, що очікує підтвердження на пристрої */
export interface DevicePendingCommand {
  id: number;
  actionCode: string;
  nameUk: string;
  nameEn: string;
  confirmationMode: ConfirmationMode;
  riskScore: number | null;
  deviceConfirmed: boolean;
  expiresAt: string | null;
  remainingSec: number;
  parameters: Array<{ value: string; unit: string | null }>;
}

/** Підсумок останньої завершеної команди для індикації результату */
export interface DeviceLastCommand {
  id: number;
  status: CommandStatus;
  nameUk: string;
  nameEn: string;
}

/** Числовий параметр швидкої дії, який користувач змінює енкодером */
export interface QuickActionParameter {
  nameUk: string;
  nameEn: string;
  unit: string | null;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

/** Пункт меню швидких дій для поворотного енкодера пристрою */
export interface DeviceQuickAction {
  id: number;
  code: string;
  nameUk: string;
  nameEn: string;
  riskLevel: RiskLevel;
  parameter: QuickActionParameter;
}

/** Серверна конфігурація, яку пристрій синхронізує в NVS */
export interface DeviceRemoteConfig {
  holdMs: number;
  ttlSeconds: number;
  pollActiveMs: number;
  pollIdleMs: number;
  sleepTimeoutSec: number;
  touchZThreshold: number;
  touchHysteresis: number;
  encoderStep: number;
  ledBrightness: number;
}

/** Повний стан для синхронізації апаратного помічника */
export interface DeviceStateResponse {
  serverTime: string;
  serverEpochSec: number;
  device: {
    id: number;
    serialNumber: string;
    name: string;
    firmwareVersion: string | null;
    ownerLocale: Locale;
    ownerName: string | null;
  };
  pendingCommand: DevicePendingCommand | null;
  lastCommand: DeviceLastCommand | null;
  quickActions: DeviceQuickAction[];
  /** Час останньої зміни налаштувань; пристрій застосовує лише нову версію */
  configVersion: number;
  config: DeviceRemoteConfig;
}

/** Результат запуску швидкої дії */
export interface QuickActionResult {
  commandId: number;
  status: CommandStatus;
  confirmationMode: ConfirmationMode | null;
  created: boolean;
}

/** Результат збереження телеметрії */
export interface TelemetryAck {
  accepted: boolean;
  recordedAt: string;
}

/** Дія разом із параметром, який можна змінити енкодером */
interface QuickActionCandidate {
  action: Action;
  parameter: ActionParameter;
}

/**
 * Обслуговує протокол синхронізації IoT-клієнта: видає поточну команду на
 * підтвердження, підсумок останньої команди, швидкі дії та серверні
 * налаштування, створює команди зі швидких дій і приймає телеметрію
 * апаратного помічника.
 */
@Injectable()
export class IotService {
  constructor(
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Action) private readonly actions: Repository<Action>,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    private readonly dataSource: DataSource,
    private readonly commandsService: CommandsService,
    private readonly settingsService: SettingsService,
  ) {}

  /**
   * Повертає стан для апаратного помічника: поточну команду, швидкі дії та
   * актуальні серверні налаштування; оновлює час останнього зв’язку
   */
  async getState(device: Device): Promise<DeviceStateResponse> {
    const now = new Date();
    await this.devices.update({ id: device.id }, { lastSeenAt: now });

    const owner = device.ownerId
      ? await this.users.findOne({
          where: { id: device.ownerId },
          relations: { role: true },
        })
      : null;

    // Спочатку оновлюються прострочені команди, потім читається підсумок
    const pending = owner
      ? await this.commandsService.findPendingForUser(owner.id)
      : null;
    const [last, quickActions, configVersion, holdMs, ttlSeconds, defaults] =
      await Promise.all([
        owner ? this.commandsService.findLastResolvedForUser(owner.id) : null,
        owner ? this.loadQuickActions(owner) : [],
        this.settingsService.getVersion(DEVICE_SETTING_KEYS),
        this.settingsService.get('confirmation.holdMs'),
        this.settingsService.get('confirmation.ttlSeconds'),
        this.settingsService.get('device.defaults'),
      ]);

    const pendingCommand: DevicePendingCommand | null = pending
      ? {
          id: pending.id,
          actionCode: pending.action.code,
          nameUk: pending.action.nameUk,
          nameEn: pending.action.nameEn,
          confirmationMode: pending.confirmationMode ?? ConfirmationMode.TAP,
          riskScore: pending.riskScore,
          deviceConfirmed: Boolean(pending.deviceConfirmedAt),
          expiresAt: pending.confirmationExpiresAt
            ? pending.confirmationExpiresAt.toISOString()
            : null,
          remainingSec: pending.confirmationExpiresAt
            ? Math.max(
                0,
                Math.ceil(
                  (pending.confirmationExpiresAt.getTime() - now.getTime()) /
                    1000,
                ),
              )
            : 0,
          parameters: pending.parameters.map((item) => ({
            value: item.value,
            unit: item.parameter.unit,
          })),
        }
      : null;

    return {
      serverTime: now.toISOString(),
      serverEpochSec: Math.floor(now.getTime() / 1000),
      device: {
        id: device.id,
        serialNumber: device.serialNumber,
        name: device.name,
        firmwareVersion: device.firmwareVersion,
        ownerLocale: owner?.locale ?? Locale.UK,
        ownerName: owner?.fullName ?? null,
      },
      pendingCommand,
      lastCommand: last
        ? {
            id: last.id,
            status: last.status,
            nameUk: last.action.nameUk,
            nameEn: last.action.nameEn,
          }
        : null,
      quickActions,
      configVersion,
      config: {
        holdMs,
        ttlSeconds,
        pollActiveMs: defaults.pollActiveMs,
        pollIdleMs: defaults.pollIdleMs,
        sleepTimeoutSec: defaults.sleepTimeoutSec,
        touchZThreshold: defaults.touchZThreshold,
        touchHysteresis: defaults.touchHysteresis,
        encoderStep: defaults.encoderStep,
        ledBrightness: defaults.ledBrightness,
      },
    };
  }

  /**
   * Створює команду власника зі швидкої дії. Команда проходить ту саму оцінку
   * ризику, що й розпізнана з тексту, тому може потребувати підтвердження.
   */
  async runQuickAction(
    device: Device,
    dto: RunQuickActionDto,
  ): Promise<QuickActionResult> {
    const owner = device.ownerId
      ? await this.users.findOne({
          where: { id: device.ownerId },
          relations: { role: true },
        })
      : null;
    if (!owner) {
      throw new ConflictException(message('device.noOwner', { id: device.id }));
    }
    const action = await this.actions.findOne({
      where: { id: dto.actionId },
      relations: { parameters: true },
    });
    const parameter = action ? this.findQuickParameter(action) : null;
    if (!parameter) {
      throw new BadRequestException(
        message('device.quickActionUnavailable', { id: dto.actionId }),
      );
    }
    const { command, created } = await this.commandsService.create(
      {
        sessionId: await this.openDeviceSession(device, owner),
        actionId: dto.actionId,
        idempotencyKey: dto.idempotencyKey,
        parameters: [{ code: parameter.code, value: String(dto.value) }],
      },
      { id: owner.id, email: owner.email, role: owner.role.code },
    );
    return {
      commandId: command.id,
      status: command.status,
      confirmationMode: command.risk.confirmationMode,
      created,
    };
  }

  /** Зберігає останній знімок телеметрії апаратного помічника */
  async recordTelemetry(
    device: Device,
    dto: DeviceTelemetryDto,
  ): Promise<TelemetryAck> {
    const now = new Date();
    const snapshot: DeviceTelemetry = {
      batteryPct: dto.batteryPct,
      batteryVoltageMv: dto.batteryVoltageMv,
      rssiDbm: dto.rssiDbm,
      rssiQuality: dto.rssiQuality,
      uptimeSec: dto.uptimeSec,
      freeHeapBytes: dto.freeHeapBytes,
      bufferedEvents: dto.bufferedEvents,
      fsmState: dto.fsmState,
      touchBaseline: dto.touchBaseline,
      srttMs: dto.srttMs,
      reportedAt: now.toISOString(),
    };
    await this.devices.update(
      { id: device.id },
      {
        telemetry: snapshot,
        firmwareVersion: dto.firmwareVersion,
        lastSeenAt: now,
      },
    );
    return { accepted: true, recordedAt: now.toISOString() };
  }

  /** Повертає відкриту сесію власника з цим пристроєм або відкриває нову */
  private async openDeviceSession(
    device: Device,
    owner: User,
  ): Promise<number> {
    const link = { userId: owner.id, deviceId: device.id };
    const current = await this.sessions.findOne({
      where: { ...link, endedAt: IsNull() },
      order: { startedAt: 'DESC' },
    });
    return (current ?? (await this.sessions.save(link))).id;
  }

  /**
   * Формує меню швидких дій власника, упорядковане за частотою виконання з
   * експоненційним згасанням (вага команди зменшується в e разів за 14 діб)
   */
  private async loadQuickActions(owner: User): Promise<DeviceQuickAction[]> {
    const [actions, scores] = await Promise.all([
      this.actions.find({
        where: { isEnabled: true, roles: { id: owner.roleId } },
        relations: { parameters: true },
      }),
      this.loadUsageScores(owner),
    ]);
    const items = actions
      .map((action) => ({ action, parameter: this.findQuickParameter(action) }))
      .filter((item): item is QuickActionCandidate => item.parameter !== null)
      .sort(
        (first, second) =>
          (scores.get(second.action.id) ?? 0) -
            (scores.get(first.action.id) ?? 0) ||
          first.action.id - second.action.id,
      )
      .slice(0, MAX_QUICK_ACTIONS);
    return Promise.all(
      items.map(async ({ action, parameter }) => ({
        id: action.id,
        code: action.code,
        nameUk: action.nameUk,
        nameEn: action.nameEn,
        riskLevel: action.riskLevel,
        parameter: await this.describeParameter(parameter),
      })),
    );
  }

  /**
   * Частота виконання дій власником: сума exp(-Δt / 14 діб) за останні
   * 60 діб
   */
  private async loadUsageScores(owner: User): Promise<Map<number, number>> {
    const rows: Array<{ id: number; score: number }> =
      await this.dataSource.query(
        `SELECT command.action_id AS id,
                SUM(EXP(-EXTRACT(EPOCH FROM (now() - command.created_at)) / (14 * 86400))) AS score
           FROM commands command
           JOIN sessions session ON session.id = command.session_id
          WHERE session.user_id = $1
            AND command.status = 'EXECUTED'
            AND command.created_at > now() - interval '60 days'
          GROUP BY command.action_id`,
        [owner.id],
      );
    return new Map(rows.map((row) => [Number(row.id), Number(row.score)]));
  }

  /**
   * Дію можна запустити енкодером, якщо в неї рівно один обов'язковий
   * параметр і це число з відомими межами; інакше повертає null
   */
  private findQuickParameter(action: Action): ActionParameter | null {
    const required = action.parameters.filter((item) => item.isRequired);
    const [parameter] = required;
    const isBoundedNumber =
      required.length === 1 &&
      (parameter.type === ParameterType.INTEGER ||
        parameter.type === ParameterType.NUMBER) &&
      parameter.minValue !== null &&
      parameter.maxValue !== null;
    return isBoundedNumber ? parameter : null;
  }

  /**
   * Описує параметр для пристрою; початкове значення — медіана останніх
   * виконаних команд, округлена до кроку зміни
   */
  private async describeParameter(
    parameter: ActionParameter,
  ): Promise<QuickActionParameter> {
    const min = parameter.minValue as number;
    const max = parameter.maxValue as number;
    const isFine =
      parameter.type === ParameterType.NUMBER && max <= FINE_STEP_MAX_VALUE;
    const step = isFine ? 0.1 : 1;
    const rows: Array<{ value: string }> = await this.dataSource.query(
      `SELECT item.value
         FROM command_parameters item
         JOIN commands command ON command.id = item.command_id
        WHERE item.parameter_id = $1
          AND command.status = 'EXECUTED'
        ORDER BY command.created_at DESC
        LIMIT $2`,
      [parameter.id, DEFAULT_VALUE_HISTORY],
    );
    const history = rows.map((row) => Number(row.value));
    const typical = history.length > 0 ? median(history) : min;
    const rounded = Number((Math.round(typical / step) * step).toFixed(1));
    return {
      nameUk: parameter.nameUk,
      nameEn: parameter.nameEn,
      unit: parameter.unit,
      min,
      max,
      step,
      defaultValue: Math.min(max, Math.max(min, rounded)),
    };
  }
}
