/** Проміжок часу доби у форматі ГГ:ХХ */
export interface TimeWindow {
  start: string;
  end: string;
}

/**
 * Повертає місцевий час доби (ГГ:ХХ) для моменту в UTC у вказаному часовому
 * поясі IANA, наприклад 'Europe/Kyiv'
 */
export function localTimeOfDay(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(moment);
}

/**
 * Перевіряє, чи потрапляє момент у проміжок [start; end) за місцевим часом
 * користувача. Рядки ГГ:ХХ однакової довжини порівнюються лексикографічно.
 */
export function isWithinTimeWindow(
  moment: Date,
  timeZone: string,
  window: TimeWindow,
): boolean {
  const time = localTimeOfDay(moment, timeZone);
  return time >= window.start && time < window.end;
}
