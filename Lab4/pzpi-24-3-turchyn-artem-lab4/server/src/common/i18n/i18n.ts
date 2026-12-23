import { Request } from 'express';
import { Locale } from '../../database/entities';
import { MESSAGES, MessageKey } from './messages';

/** Значення, які підставляються в текст повідомлення */
export type MessageParams = Record<string, string | number>;

/**
 * Повідомлення, яке перекладається мовою клієнта під час формування відповіді
 */
export interface LocalizedMessage {
  key: MessageKey;
  params?: MessageParams;
}

/** Мова, якою відповідає API, якщо клієнт не вказав іншу */
export const DEFAULT_LOCALE = Locale.UK;

const SUPPORTED_LOCALES: readonly string[] = Object.values(Locale);

/**
 * Створює повідомлення для винятку, наприклад:
 * throw new NotFoundException(message('command.notFound', { id }))
 */
export function message(
  key: MessageKey,
  params?: MessageParams,
): LocalizedMessage {
  return { key, params };
}

/** Перевіряє, чи є тіло винятку повідомленням для перекладу */
export function isLocalizedMessage(value: unknown): value is LocalizedMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    typeof value.key === 'string' &&
    value.key in MESSAGES
  );
}

/** Повертає текст повідомлення обраною мовою з підставленими параметрами */
export function translate(
  key: MessageKey,
  locale: Locale,
  params: MessageParams = {},
): string {
  const template: string = MESSAGES[key][locale];
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    params[name] !== undefined ? String(params[name]) : placeholder,
  );
}

/**
 * Визначає мову відповіді: параметр запиту lang, потім заголовок
 * Accept-Language (у порядку переваги), інакше українська
 */
export function resolveLocale(request: Request): Locale {
  const queryLocale = request.query?.lang;
  if (typeof queryLocale === 'string' && isSupported(queryLocale)) {
    return queryLocale;
  }
  const header = request.headers['accept-language'] ?? '';
  const preferred = header
    .split(',')
    .map((part) => part.split(';')[0].trim().slice(0, 2).toLowerCase())
    .find(isSupported);
  return preferred ?? DEFAULT_LOCALE;
}

function isSupported(language: string): language is Locale {
  return SUPPORTED_LOCALES.includes(language);
}
