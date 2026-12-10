import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  modifiedZScore,
  roundTo,
  smoothedRate,
} from '../common/utils/stats.util';
import { isWithinTimeWindow } from '../common/utils/time.util';
import {
  Action,
  ActionParameter,
  Command,
  CommandParameter,
  CommandStatus,
  ConfirmationMode,
  ParameterType,
  RiskFactors,
  RiskLevel,
} from '../database/entities';
import { RiskThresholds } from '../settings/settings.definitions';
import { SettingsService } from '../settings/settings.service';

/** Числове значення базового рівня ризику дії */
const BASE_RISK_SCORES: Readonly<Record<RiskLevel, number>> = {
  [RiskLevel.LOW]: 0.1,
  [RiskLevel.MEDIUM]: 0.5,
  [RiskLevel.HIGH]: 0.9,
};

/**
 * Мінімальний режим підтвердження для рівня ризику дії: оцінка може лише
 * посилити його, тому команда високого ризику ніколи не виконується без
 * фізичного підтвердження
 */
const MINIMAL_MODES: Readonly<Record<RiskLevel, ConfirmationMode>> = {
  [RiskLevel.LOW]: ConfirmationMode.AUTO,
  [RiskLevel.MEDIUM]: ConfirmationMode.TAP,
  [RiskLevel.HIGH]: ConfirmationMode.HOLD_AND_PHONE,
};

/** Режими підтвердження від найслабшого до найсильнішого */
const MODE_ORDER: readonly ConfirmationMode[] = [
  ConfirmationMode.AUTO,
  ConfirmationMode.TAP,
  ConfirmationMode.HOLD_AND_PHONE,
];

/** Скільки останніх виконаних значень параметра аналізується */
const HISTORY_SIZE = 100;
/** Менша історія не дає статистично значущої оцінки відхилення */
const MIN_HISTORY_SIZE = 5;
/** Модифікований z-показник, з якого значення вважається викидом */
const OUTLIER_Z_SCORE = 3.5;
/** Апріорний бета-розподіл частки помилок із середнім 1 / (1 + 9) = 0,1 */
const ERROR_PRIOR_ALPHA = 1;
const ERROR_PRIOR_BETA = 9;
/** Період, за який рахується частка помилок користувача */
const ERROR_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Стани, які вважаються помилкою або відмовою від команди */
const ERROR_STATUSES = [
  CommandStatus.FAILED,
  CommandStatus.CANCELLED,
  CommandStatus.EXPIRED,
];

/** Значення параметра команди разом з описом параметра дії */
export interface ResolvedValue {
  parameter: ActionParameter;
  value: string;
}

/** Вхідні дані для оцінки ризику команди */
export interface RiskInput {
  userId: number;
  timeZone: string;
  action: Action;
  values: ResolvedValue[];
  confidence: number;
}

/** Результат оцінки: інтегральна оцінка, фактори та режим підтвердження */
export interface RiskAssessment {
  score: number;
  factors: RiskFactors;
  mode: ConfirmationMode;
}

/**
 * Бізнес-логіка підтвердження: інтегральна оцінка ризику команди як зважена
 * сума нормованих факторів R = Σ wᵢ·fᵢ, де fᵢ ∈ [0; 1], Σ wᵢ = 1, та вибір
 * режиму підтвердження за порогами
 */
@Injectable()
export class RiskService {
  constructor(
    @InjectRepository(Command) private readonly commands: Repository<Command>,
    @InjectRepository(CommandParameter)
    private readonly commandParameters: Repository<CommandParameter>,
    private readonly settingsService: SettingsService,
  ) {}

  /** Обчислює оцінку ризику команди та потрібний режим підтвердження */
  async assess(input: RiskInput): Promise<RiskAssessment> {
    const [weights, thresholds, workingHours] = await Promise.all([
      this.settingsService.get('risk.weights'),
      this.settingsService.get('risk.thresholds'),
      this.settingsService.get('workingHours'),
    ]);
    const factors: RiskFactors = {
      base: BASE_RISK_SCORES[input.action.riskLevel],
      deviation: await this.deviationFactor(input.values),
      uncertainty: roundTo(1 - input.confidence),
      userErrors: await this.userErrorFactor(input.userId),
      offHours: isWithinTimeWindow(new Date(), input.timeZone, workingHours)
        ? 0
        : 1,
    };
    const fields = Object.keys(factors) as Array<keyof RiskFactors>;
    const score = roundTo(
      fields.reduce((sum, field) => sum + weights[field] * factors[field], 0),
    );
    return {
      score,
      factors,
      mode: this.selectMode(score, thresholds, input.action.riskLevel),
    };
  }

  /**
   * Режим за порогами оцінки, але не слабший за мінімальний режим рівня
   * ризику дії
   */
  private selectMode(
    score: number,
    thresholds: RiskThresholds,
    riskLevel: RiskLevel,
  ): ConfirmationMode {
    let byScore = ConfirmationMode.AUTO;
    if (score >= thresholds.hold) {
      byScore = ConfirmationMode.HOLD_AND_PHONE;
    } else if (score >= thresholds.tap) {
      byScore = ConfirmationMode.TAP;
    }
    const minimal = MINIMAL_MODES[riskLevel];
    return MODE_ORDER.indexOf(byScore) > MODE_ORDER.indexOf(minimal)
      ? byScore
      : minimal;
  }

  /**
   * Фактор відхилення: для кожного числового параметра обчислюється
   * модифікований z-показник відносно історії виконаних команд і нормується
   * порогом викиду 3,5; береться найбільше значення серед параметрів
   */
  private async deviationFactor(values: ResolvedValue[]): Promise<number> {
    let factor = 0;
    for (const { parameter, value } of values) {
      if (
        parameter.type !== ParameterType.INTEGER &&
        parameter.type !== ParameterType.NUMBER
      ) {
        continue;
      }
      const history = await this.loadHistory(parameter.id);
      if (history.length < MIN_HISTORY_SIZE) {
        continue;
      }
      const score = Math.abs(modifiedZScore(Number(value), history));
      factor = Math.max(factor, Math.min(score / OUTLIER_Z_SCORE, 1));
    }
    return roundTo(factor);
  }

  /** Останні значення параметра у виконаних командах */
  private async loadHistory(parameterId: number): Promise<number[]> {
    const rows = await this.commandParameters
      .createQueryBuilder('item')
      .innerJoin('item.command', 'command')
      .select('item.value', 'value')
      .where('item.parameterId = :parameterId', { parameterId })
      .andWhere('command.status = :status', { status: CommandStatus.EXECUTED })
      .orderBy('command.createdAt', 'DESC')
      .limit(HISTORY_SIZE)
      .getRawMany<{ value: string }>();
    return rows.map((row) => Number(row.value)).filter(Number.isFinite);
  }

  /**
   * Частка помилкових, скасованих і прострочених команд користувача за
   * останні 30 днів зі згладжуванням бета-біноміальною моделлю
   */
  private async userErrorFactor(userId: number): Promise<number> {
    const since = new Date(Date.now() - ERROR_WINDOW_DAYS * DAY_MS);
    const row = await this.commands
      .createQueryBuilder('command')
      .innerJoin('command.session', 'session')
      .select('COUNT(*)', 'total')
      .addSelect(
        'COUNT(*) FILTER (WHERE command.status IN (:...errorStatuses))',
        'errors',
      )
      .where('session.userId = :userId', { userId })
      .andWhere('command.createdAt >= :since', { since })
      .setParameter('errorStatuses', ERROR_STATUSES)
      .getRawOne<{ total: string; errors: string }>();
    return roundTo(
      smoothedRate(
        Number(row?.errors ?? 0),
        Number(row?.total ?? 0),
        ERROR_PRIOR_ALPHA,
        ERROR_PRIOR_BETA,
      ),
    );
  }
}
