import { CommandParameterValueDto } from '../commands/dto/create-command.dto';
import { roundTo } from '../common/utils/stats.util';
import { Action, ActionParameter, ParameterType } from '../database/entities';

/** Довжина основи слова для спрощеного стемінгу (закінчення відкидаються) */
const STEM_LENGTH = 5;
/** Коротші слова (прийменники, сполучники) не враховуються */
const MIN_WORD_LENGTH = 3;
const NUMBER_PATTERN = /^-?\d+(?:[.,]\d+)?$/;
/** Код на зразок SKU-778 або AB12: літери, за ними цифри */
const CODE_PATTERN = /^\p{L}+-?\d+$/u;
const TRUE_WORDS = ['так', 'увімкни', 'yes', 'true', 'on'];
const FALSE_WORDS = ['ні', 'вимкни', 'no', 'false', 'off'];

/** Результат зіставлення запиту з каталогом за ключовими словами */
export interface KeywordMatch {
  action: Action;
  confidence: number;
  parameters: CommandParameterValueDto[];
}

/** Значення, знайдені в тексті запиту, з яких заповнюються параметри */
interface ValuePool {
  numbers: string[];
  codes: string[];
  freeText: string;
  flag: string | null;
}

/** Розбиває текст на слова в нижньому регістрі (апостроф не розриває слово) */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’ʼ`]/g, '')
    .split(/[^\p{L}\p{N}.,-]+/u)
    .map((word) => word.replace(/^[.,-]+|[.,-]+$/g, ''))
    .filter((word) => word.length > 0);
}

/**
 * Резервне розпізнавання запиту без мовної моделі.
 * Вага збігу основи слова — обернена документна частота idf = ln(1 + N / df),
 * де N — кількість дій, df — кількість дій з цією основою: слово, характерне
 * лише для однієї дії, важить більше за спільне. Оцінка дії S — сума ваг
 * збігів. Впевненість = S₁ / (S₁ + S₂) · (1 − e^(−S₁)), де S₁ і S₂ — дві
 * найкращі оцінки: перший множник зменшує впевненість за неоднозначності,
 * другий — за слабкого збігу.
 */
export function matchByKeywords(
  text: string,
  catalog: Action[],
): KeywordMatch | null {
  const requestStems = new Set(
    tokenize(text).filter(isMeaningfulWord).map(stem),
  );
  const stemsByAction = new Map(
    catalog.map((action) => [action.id, actionStems(action)]),
  );
  const documentFrequency = new Map<string, number>();
  stemsByAction.forEach((stems) =>
    stems.forEach((item) =>
      documentFrequency.set(item, (documentFrequency.get(item) ?? 0) + 1),
    ),
  );
  const scores = catalog
    .map((action) => {
      const stems = stemsByAction.get(action.id) as Set<string>;
      const score = [...requestStems]
        .filter((item) => stems.has(item))
        .reduce(
          (sum, item) =>
            sum +
            Math.log(1 + catalog.length / (documentFrequency.get(item) ?? 1)),
          0,
        );
      return { action, score };
    })
    .sort((first, second) => second.score - first.score);
  const [best, second] = scores;
  if (!best || best.score === 0) {
    return null;
  }
  const share = best.score / (best.score + (second?.score ?? 0));
  const stems = stemsByAction.get(best.action.id) as Set<string>;
  return {
    action: best.action,
    confidence: roundTo(share * (1 - Math.exp(-best.score))),
    parameters: extractParameters(text, best.action.parameters, stems),
  };
}

/**
 * Виділяє значення параметрів дії з тексту: числа — для числових параметрів
 * за порядком, код на зразок SKU-778 — для рядкового параметра, інакше решта
 * слів запиту без ключових слів (наприклад, текст нотатки)
 */
function extractParameters(
  text: string,
  parameters: ActionParameter[],
  keywordStems: Set<string>,
): CommandParameterValueDto[] {
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  const normalized = words.map((word) => tokenize(word)[0] ?? '');
  const pool: ValuePool = {
    numbers: normalized
      .filter((word) => NUMBER_PATTERN.test(word))
      .map((word) => word.replace(',', '.')),
    codes: words
      .map((word) => word.replace(/[^\p{L}\p{N}-]/gu, ''))
      .filter((word) => CODE_PATTERN.test(word)),
    freeText: words
      .filter((_, index) => !keywordStems.has(stem(normalized[index])))
      .join(' '),
    flag: findFlag(normalized),
  };
  const result: CommandParameterValueDto[] = [];
  for (const parameter of parameters) {
    const value = takeValue(parameter, pool);
    if (value) {
      result.push({ code: parameter.code, value });
    }
  }
  return result;
}

/** Бере з набору наступне значення, що відповідає типу параметра */
function takeValue(
  parameter: ActionParameter,
  pool: ValuePool,
): string | undefined {
  switch (parameter.type) {
    case ParameterType.INTEGER:
    case ParameterType.NUMBER:
      return pool.numbers.shift();
    case ParameterType.BOOLEAN:
      return pool.flag ?? undefined;
    default: {
      const code = pool.codes.shift();
      if (code) {
        return code;
      }
      const freeText = pool.freeText;
      pool.freeText = '';
      return freeText || undefined;
    }
  }
}

function findFlag(words: string[]): string | null {
  if (words.some((word) => TRUE_WORDS.includes(word))) {
    return 'true';
  }
  return words.some((word) => FALSE_WORDS.includes(word)) ? 'false' : null;
}

/** Основи ключових слів і назв дії */
function actionStems(action: Action): Set<string> {
  const words = [
    ...action.keywords.map((item) => item.keyword),
    action.nameUk,
    action.nameEn,
  ].flatMap(tokenize);
  return new Set(words.filter(isMeaningfulWord).map(stem));
}

function isMeaningfulWord(word: string): boolean {
  return word.length >= MIN_WORD_LENGTH && !/\d/.test(word);
}

function stem(word: string): string {
  return word.slice(0, STEM_LENGTH);
}
