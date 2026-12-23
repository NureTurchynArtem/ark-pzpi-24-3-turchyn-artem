import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UNIT_CODES } from '../common/units/units';
import { MeasurementSystem } from '../database/entities';

/** Підтримувана локаль і система мір, прийнята в ній за замовчуванням */
interface SupportedLocale {
  tag: string;
  measurementSystem: MeasurementSystem;
}

const SUPPORTED_LOCALES: readonly SupportedLocale[] = [
  { tag: 'uk-UA', measurementSystem: MeasurementSystem.METRIC },
  { tag: 'en-GB', measurementSystem: MeasurementSystem.IMPERIAL },
  { tag: 'en-US', measurementSystem: MeasurementSystem.US },
];

/** Момент і число, на яких показуються формати локалі */
const SAMPLE_MOMENT = new Date(Date.UTC(2026, 11, 9, 14, 30));
const SAMPLE_NUMBER = 1234567.891;

/** Опис формату даних у локалі */
interface LocaleInfo {
  tag: string;
  name: string;
  charset: string;
  textDirection: 'ltr' | 'rtl';
  measurementSystem: MeasurementSystem;
  decimalSeparator: string;
  dateTimeExample: string;
  numberExample: string;
}

/** Відповідь довідника локалей */
interface LocalesResponse {
  locales: LocaleInfo[];
  units: string[];
}

@ApiTags('Локалізація')
@Controller('locales')
export class LocalesController {
  @Get()
  @ApiOperation({
    summary:
      'Підтримувані локалі: кодування, напрям тексту, формати дати і чисел, ' +
      'система мір; перелік одиниць вимірювання',
  })
  findAll(): LocalesResponse {
    return {
      locales: SUPPORTED_LOCALES.map((locale) => this.describe(locale)),
      units: UNIT_CODES,
    };
  }

  /** Формує опис локалі засобами Intl (дані ICU) */
  private describe({ tag, measurementSystem }: SupportedLocale): LocaleInfo {
    const numberFormat = new Intl.NumberFormat(tag);
    const decimalSeparator =
      numberFormat.formatToParts(1.5).find((part) => part.type === 'decimal')
        ?.value ?? '.';
    return {
      tag,
      name: new Intl.DisplayNames([tag], { type: 'language' }).of(tag) ?? tag,
      charset: 'UTF-8',
      textDirection: 'ltr',
      measurementSystem,
      decimalSeparator,
      dateTimeExample: new Intl.DateTimeFormat(tag, {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(SAMPLE_MOMENT),
      numberExample: numberFormat.format(SAMPLE_NUMBER),
    };
  }
}
