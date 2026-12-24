import { appConfig } from '../config/app.config';
import { LocalizedMessage, message } from '../common/i18n/i18n';
import { TimeWindow } from '../common/utils/time.util';
import { RiskFactors } from '../database/entities';

/** Ваги факторів інтегральної оцінки ризику (їхня сума дорівнює 1) */
export type RiskWeights = RiskFactors;

/** Пороги інтегральної оцінки ризику для вибору режиму підтвердження */
export interface RiskThresholds {
  tap: number;
  hold: number;
}

/** Параметри звернення до великої мовної моделі (ключ API — лише в .env) */
export interface LlmSettings {
  enabled: boolean;
  model: string;
  timeoutMs: number;
}

/** Налаштування поведінки IoT-клієнта за замовчуванням */
export interface DeviceDefaultsSettings {
  pollActiveMs: number;
  pollIdleMs: number;
  sleepTimeoutSec: number;
  touchZThreshold: number;
  touchHysteresis: number;
  encoderStep: number;
  ledBrightness: number;
  requireSignature: boolean;
}

/** Типи значень усіх системних налаштувань */
export interface SettingValues {
  'risk.weights': RiskWeights;
  'risk.thresholds': RiskThresholds;
  'confirmation.ttlSeconds': number;
  'confirmation.holdMs': number;
  workingHours: TimeWindow;
  'intent.minConfidence': number;
  llm: LlmSettings;
  'device.defaults': DeviceDefaultsSettings;
}

export type SettingKey = keyof SettingValues;

/** Опис налаштування: значення за замовчуванням і правило перевірки */
interface SettingDefinition<K extends SettingKey> {
  defaultValue: SettingValues[K];
  validate(value: unknown, key: K): LocalizedMessage | null;
}

/** Допустима похибка суми ваг через округлення дробових чисел */
const WEIGHTS_SUM_TOLERANCE = 0.001;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Опис усіх системних налаштувань бізнес-логіки */
export const SETTING_DEFINITIONS: {
  [K in SettingKey]: SettingDefinition<K>;
} = {
  'risk.weights': {
    defaultValue: {
      base: 0.3,
      deviation: 0.3,
      uncertainty: 0.2,
      userErrors: 0.1,
      offHours: 0.1,
    },
    validate(value, key) {
      const fields = [
        'base',
        'deviation',
        'uncertainty',
        'userErrors',
        'offHours',
      ];
      if (!hasNumberFields(value, fields, 0, 1)) {
        return message('setting.invalidStructure', {
          key,
          fields: fields.join(', '),
        });
      }
      const sum = fields.reduce((total, field) => total + value[field], 0);
      return Math.abs(sum - 1) > WEIGHTS_SUM_TOLERANCE
        ? message('setting.weightsSum')
        : null;
    },
  },
  'risk.thresholds': {
    defaultValue: { tap: 0.3, hold: 0.45 },
    validate(value, key) {
      if (!hasNumberFields(value, ['tap', 'hold'], 0, 1)) {
        return message('setting.invalidStructure', {
          key,
          fields: 'tap, hold',
        });
      }
      return value.tap > 0 && value.tap < value.hold && value.hold < 1
        ? null
        : message('setting.thresholdsOrder');
    },
  },
  'confirmation.ttlSeconds': {
    defaultValue: 60,
    validate: (value, key) => validateInteger(value, key, 10, 600),
  },
  'confirmation.holdMs': {
    defaultValue: 1500,
    validate: (value, key) => validateInteger(value, key, 300, 10000),
  },
  workingHours: {
    defaultValue: { start: '08:00', end: '20:00' },
    validate(value) {
      const isValid =
        isPlainObject(value) &&
        hasExactKeys(value, ['start', 'end']) &&
        typeof value.start === 'string' &&
        typeof value.end === 'string' &&
        TIME_PATTERN.test(value.start) &&
        TIME_PATTERN.test(value.end) &&
        value.start < value.end;
      return isValid ? null : message('setting.workingHours');
    },
  },
  'intent.minConfidence': {
    defaultValue: 0.6,
    validate: (value, key) =>
      typeof value === 'number' && value >= 0 && value <= 1
        ? null
        : message('setting.numberRange', { key, min: 0, max: 1 }),
  },
  llm: {
    defaultValue: {
      enabled: true,
      model: appConfig.llm.model,
      timeoutMs: 8000,
    },
    validate(value, key) {
      const isValid =
        isPlainObject(value) &&
        hasExactKeys(value, ['enabled', 'model', 'timeoutMs']) &&
        typeof value.enabled === 'boolean' &&
        typeof value.model === 'string' &&
        value.model.length > 0 &&
        value.model.length <= 100 &&
        Number.isInteger(value.timeoutMs) &&
        Number(value.timeoutMs) >= 1000 &&
        Number(value.timeoutMs) <= 30000;
      return isValid
        ? null
        : message('setting.invalidStructure', {
            key,
            fields: 'enabled, model, timeoutMs (1000–30000)',
          });
    },
  },
  'device.defaults': {
    defaultValue: {
      pollActiveMs: 1000,
      pollIdleMs: 8000,
      sleepTimeoutSec: 60,
      touchZThreshold: 4.5,
      touchHysteresis: 0.6,
      encoderStep: 1,
      ledBrightness: 180,
      requireSignature: false,
    },
    validate(value, key) {
      const fields = [
        'pollActiveMs',
        'pollIdleMs',
        'sleepTimeoutSec',
        'touchZThreshold',
        'touchHysteresis',
        'encoderStep',
        'ledBrightness',
        'requireSignature',
      ];
      const isValid =
        isPlainObject(value) &&
        hasExactKeys(value, fields) &&
        Number.isInteger(value.pollActiveMs) &&
        Number(value.pollActiveMs) >= 1000 &&
        Number(value.pollActiveMs) <= 15000 &&
        Number.isInteger(value.pollIdleMs) &&
        Number(value.pollIdleMs) >= Number(value.pollActiveMs) &&
        Number(value.pollIdleMs) <= 60000 &&
        Number.isInteger(value.sleepTimeoutSec) &&
        Number(value.sleepTimeoutSec) >= 15 &&
        Number(value.sleepTimeoutSec) <= 3600 &&
        typeof value.touchZThreshold === 'number' &&
        value.touchZThreshold >= 2 &&
        value.touchZThreshold <= 12 &&
        typeof value.touchHysteresis === 'number' &&
        value.touchHysteresis >= 0.3 &&
        value.touchHysteresis <= 0.9 &&
        Number.isInteger(value.encoderStep) &&
        Number(value.encoderStep) >= 1 &&
        Number(value.encoderStep) <= 10 &&
        Number.isInteger(value.ledBrightness) &&
        Number(value.ledBrightness) >= 10 &&
        Number(value.ledBrightness) <= 255 &&
        typeof value.requireSignature === 'boolean';
      return isValid
        ? null
        : message('setting.invalidStructure', {
            key,
            fields: fields.join(', '),
          });
    },
  },
};

/** Опис налаштування без прив'язки до типу значення конкретного ключа */
export interface SettingRule {
  defaultValue: unknown;
  validate(value: unknown, key: string): LocalizedMessage | null;
}

/** Перевіряє, чи є ключ відомим налаштуванням */
export function isSettingKey(key: string): key is SettingKey {
  return key in SETTING_DEFINITIONS;
}

/** Повертає опис налаштування за ключем */
export function getSettingRule(key: SettingKey): SettingRule {
  return SETTING_DEFINITIONS[key];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Об'єкт має рівно вказані поля (без зайвих) */
function hasExactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => key in value);
}

/** Об'єкт має рівно вказані поля, і всі вони — числа в діапазоні [min; max] */
function hasNumberFields(
  value: unknown,
  fields: string[],
  min: number,
  max: number,
): value is Record<string, number> {
  return (
    isPlainObject(value) &&
    hasExactKeys(value, fields) &&
    fields.every((field) => {
      const item = value[field];
      return typeof item === 'number' && item >= min && item <= max;
    })
  );
}

function validateInteger(
  value: unknown,
  key: string,
  min: number,
  max: number,
): LocalizedMessage | null {
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max
    ? null
    : message('setting.numberRange', { key, min, max });
}
