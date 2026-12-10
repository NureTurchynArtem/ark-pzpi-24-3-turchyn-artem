/**
 * Коефіцієнт модифікованого z-показника Іглевича — Хоагліна: 0,6745 — квантиль
 * стандартного нормального розподілу рівня 0,75, завдяки якому MAD узгоджується
 * зі стандартним відхиленням
 */
const MODIFIED_Z_SCORE_FACTOR = 0.6745;

/** Округлює число до вказаної кількості знаків після коми */
export function roundTo(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Медіана вибірки (для парної кількості — середнє двох центральних значень) */
export function median(values: readonly number[]): number {
  if (values.length === 0) {
    return Number.NaN;
  }
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

/** Медіанне абсолютне відхилення: медіана відстаней значень до медіани */
export function medianAbsoluteDeviation(
  values: readonly number[],
  center = median(values),
): number {
  return median(values.map((value) => Math.abs(value - center)));
}

/**
 * Модифікований z-показник значення відносно вибірки:
 * M = 0,6745 · (x − медіана) / MAD.
 * На відміну від звичайного z-показника, медіана і MAD стійкі до викидів в
 * історії. Якщо MAD = 0 (усі значення однакові), будь-яке інше значення
 * вважається нескінченно далеким.
 */
export function modifiedZScore(
  value: number,
  sample: readonly number[],
): number {
  const center = median(sample);
  const deviation = medianAbsoluteDeviation(sample, center);
  if (deviation === 0) {
    return value === center ? 0 : Number.POSITIVE_INFINITY;
  }
  return (MODIFIED_Z_SCORE_FACTOR * (value - center)) / deviation;
}

/**
 * Згладжена оцінка частки подій за бета-біноміальною моделлю:
 * (k + α) / (n + α + β). Для нових користувачів без історії дає апріорне
 * середнє α / (α + β) замість різких значень 0 або 1.
 */
export function smoothedRate(
  successes: number,
  total: number,
  priorAlpha: number,
  priorBeta: number,
): number {
  return (successes + priorAlpha) / (total + priorAlpha + priorBeta);
}
