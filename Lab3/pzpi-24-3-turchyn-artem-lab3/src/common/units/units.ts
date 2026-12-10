import { MeasurementSystem } from '../../database/entities';
import { roundTo } from '../utils/stats.util';

/** Фізична величина, у межах якої одиниці можна перетворювати одна на одну */
type Dimension = 'mass' | 'length' | 'volume' | 'temperature';

/**
 * Опис одиниці вимірювання: значення в базовій одиниці величини (кг, м, л, °C)
 * обчислюється як value · factor + offset
 */
interface UnitDefinition {
  dimension: Dimension;
  factor: number;
  offset?: number;
}

/**
 * Підтримувані одиниці. Американська та англійська (імперська) системи мір
 * відрізняються, зокрема, галоном, пінтою, рідкою унцією та тонною.
 */
const UNITS: Readonly<Record<string, UnitDefinition>> = {
  kg: { dimension: 'mass', factor: 1 },
  g: { dimension: 'mass', factor: 0.001 },
  t: { dimension: 'mass', factor: 1000 },
  lb: { dimension: 'mass', factor: 0.45359237 },
  oz: { dimension: 'mass', factor: 0.028349523125 },
  ton_us: { dimension: 'mass', factor: 907.18474 },
  ton_uk: { dimension: 'mass', factor: 1016.0469088 },
  m: { dimension: 'length', factor: 1 },
  cm: { dimension: 'length', factor: 0.01 },
  km: { dimension: 'length', factor: 1000 },
  in: { dimension: 'length', factor: 0.0254 },
  ft: { dimension: 'length', factor: 0.3048 },
  mi: { dimension: 'length', factor: 1609.344 },
  l: { dimension: 'volume', factor: 1 },
  ml: { dimension: 'volume', factor: 0.001 },
  gal_us: { dimension: 'volume', factor: 3.785411784 },
  gal_uk: { dimension: 'volume', factor: 4.54609 },
  pt_us: { dimension: 'volume', factor: 0.473176473 },
  pt_uk: { dimension: 'volume', factor: 0.56826125 },
  fl_oz_us: { dimension: 'volume', factor: 0.0295735295625 },
  fl_oz_uk: { dimension: 'volume', factor: 0.0284130625 },
  c: { dimension: 'temperature', factor: 1 },
  // °C = (°F − 32) · 5/9 = °F · 5/9 − 160/9
  f: { dimension: 'temperature', factor: 5 / 9, offset: -160 / 9 },
};

/** Одиниця, якою показується значення метричного параметра в кожній системі мір */
const SYSTEM_UNITS: Readonly<
  Record<string, Record<MeasurementSystem, string>>
> = {
  kg: { METRIC: 'kg', US: 'lb', IMPERIAL: 'lb' },
  g: { METRIC: 'g', US: 'oz', IMPERIAL: 'oz' },
  t: { METRIC: 't', US: 'ton_us', IMPERIAL: 'ton_uk' },
  km: { METRIC: 'km', US: 'mi', IMPERIAL: 'mi' },
  m: { METRIC: 'm', US: 'ft', IMPERIAL: 'ft' },
  cm: { METRIC: 'cm', US: 'in', IMPERIAL: 'in' },
  l: { METRIC: 'l', US: 'gal_us', IMPERIAL: 'gal_uk' },
  ml: { METRIC: 'ml', US: 'fl_oz_us', IMPERIAL: 'fl_oz_uk' },
  c: { METRIC: 'c', US: 'f', IMPERIAL: 'c' },
};

/** Коди всіх підтримуваних одиниць (передаються мовній моделі) */
export const UNIT_CODES = Object.keys(UNITS);

/** Чи можна перетворити значення з однієї одиниці на іншу */
export function isConvertible(from: string, to: string): boolean {
  const source = UNITS[from];
  const target = UNITS[to];
  return Boolean(source && target && source.dimension === target.dimension);
}

/**
 * Перетворює значення між одиницями однієї величини через базову одиницю;
 * перед викликом потрібно перевірити isConvertible
 */
export function convertUnit(value: number, from: string, to: string): number {
  const source = UNITS[from];
  const target = UNITS[to];
  const baseValue = value * source.factor + (source.offset ?? 0);
  return (baseValue - (target.offset ?? 0)) / target.factor;
}

/** Одиниця, якою показується значення параметра в обраній системі мір */
export function unitForSystem(unit: string, system: MeasurementSystem): string {
  return SYSTEM_UNITS[unit]?.[system] ?? unit;
}

/**
 * Перетворює межу діапазону параметра на одиницю відображення; null
 * залишається null
 */
export function convertLimit(
  value: number | null,
  from: string,
  to: string,
): number | null {
  if (value === null || from === to) {
    return value;
  }
  return roundTo(convertUnit(value, from, to), 3);
}
