import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuthUser } from '../auth/auth.types';
import { roundTo } from '../common/utils/stats.util';
import { RecognitionSource, User } from '../database/entities';
import { StatisticsQueryDto } from './dto/statistics-query.dto';

/** Період статистики за замовчуванням */
const DEFAULT_PERIOD_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Час від створення команди до завершення виконання, мс */
const LATENCY_MS = 'EXTRACT(EPOCH FROM c.completed_at - c.created_at) * 1000';
const IS_COMPLETED = "c.status = 'EXECUTED' AND c.completed_at IS NOT NULL";

/** Статистика команд однієї дії */
export interface ActionStatistics {
  actionId: number;
  code: string;
  nameUk: string;
  nameEn: string;
  total: number;
  executed: number;
  failed: number;
  cancelled: number;
  expired: number;
  /** Частка невдалих, скасованих і прострочених команд */
  errorRate: number;
  /** Медіана часу від створення до виконання, мс */
  medianMs: number | null;
  /** 95-й процентиль часу від створення до виконання, мс */
  p95Ms: number | null;
}

/** Кількість команд за день (день визначається в часовому поясі запиту) */
export interface DailyStatistics {
  day: string;
  total: number;
  executed: number;
  errors: number;
}

/** Якість розпізнавання: кількість команд і середня впевненість за способом */
export interface RecognitionStatistics {
  source: RecognitionSource;
  total: number;
  averageConfidence: number;
}

/** Зведена статистика команд за період */
export interface CommandStatistics {
  from: Date;
  to: Date;
  timeZone: string;
  byAction: ActionStatistics[];
  byDay: DailyStatistics[];
  recognition: RecognitionStatistics[];
}

/** Рядок агрегованого запиту статистики за дією */
type ActionStatisticsRow = Omit<ActionStatistics, 'errorRate'>;

/**
 * Аналітика журналу команд: агрегати помилок за діями та днями, медіана і
 * 95-й процентиль часу виконання, якість розпізнавання запитів. Агрегати
 * обчислюються в PostgreSQL, щоб не передавати сирі записи в застосунок.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  /** Повертає статистику команд за період у часовому поясі користувача */
  async getCommandStatistics(
    query: StatisticsQueryDto,
    user: AuthUser,
  ): Promise<CommandStatistics> {
    const to = query.to ?? new Date();
    const from =
      query.from ?? new Date(to.getTime() - DEFAULT_PERIOD_DAYS * DAY_MS);
    const timeZone =
      query.timeZone ??
      (await this.users.findOneByOrFail({ id: user.id })).timeZone;
    const [byAction, byDay, recognition] = await Promise.all([
      this.statisticsByAction(from, to),
      this.statisticsByDay(from, to, timeZone),
      this.recognitionStatistics(from, to),
    ]);
    return { from, to, timeZone, byAction, byDay, recognition };
  }

  /**
   * Кількість команд за станами та процентилі часу виконання для кожної дії.
   * percentile_cont обчислює неперервний процентиль з лінійною інтерполяцією
   * між сусідніми значеннями впорядкованої вибірки.
   */
  private async statisticsByAction(
    from: Date,
    to: Date,
  ): Promise<ActionStatistics[]> {
    const rows: ActionStatisticsRow[] = await this.dataSource.query(
      `SELECT a.id AS "actionId", a.code, a.name_uk AS "nameUk",
              a.name_en AS "nameEn",
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE c.status = 'EXECUTED')::int AS executed,
              COUNT(*) FILTER (WHERE c.status = 'FAILED')::int AS failed,
              COUNT(*) FILTER (WHERE c.status = 'CANCELLED')::int AS cancelled,
              COUNT(*) FILTER (WHERE c.status = 'EXPIRED')::int AS expired,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY ${LATENCY_MS})
                FILTER (WHERE ${IS_COMPLETED}) AS "medianMs",
              percentile_cont(0.95) WITHIN GROUP (ORDER BY ${LATENCY_MS})
                FILTER (WHERE ${IS_COMPLETED}) AS "p95Ms"
         FROM commands c
         JOIN actions a ON a.id = c.action_id
        WHERE c.created_at BETWEEN $1 AND $2
        GROUP BY a.id
        ORDER BY total DESC, a.id`,
      [from, to],
    );
    return rows.map((row) => ({
      ...row,
      errorRate: roundTo(
        (row.failed + row.cancelled + row.expired) / row.total,
      ),
      medianMs: row.medianMs === null ? null : Math.round(row.medianMs),
      p95Ms: row.p95Ms === null ? null : Math.round(row.p95Ms),
    }));
  }

  /**
   * Кількість команд за днями. Час зберігається в UTC, а день визначається
   * перетворенням у місцевий час (AT TIME ZONE), тому команда о 23:30 за Києвом
   * потрапляє у свій день, а не в наступний за UTC.
   */
  private statisticsByDay(
    from: Date,
    to: Date,
    timeZone: string,
  ): Promise<DailyStatistics[]> {
    return this.dataSource.query(
      `SELECT to_char(c.created_at AT TIME ZONE $3, 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE c.status = 'EXECUTED')::int AS executed,
              COUNT(*) FILTER (
                WHERE c.status IN ('FAILED', 'CANCELLED', 'EXPIRED')
              )::int AS errors
         FROM commands c
        WHERE c.created_at BETWEEN $1 AND $2
        GROUP BY 1
        ORDER BY 1`,
      [from, to, timeZone],
    );
  }

  /** Кількість команд і середня впевненість за способом розпізнавання */
  private async recognitionStatistics(
    from: Date,
    to: Date,
  ): Promise<RecognitionStatistics[]> {
    const rows: RecognitionStatistics[] = await this.dataSource.query(
      `SELECT c.recognition_source AS source, COUNT(*)::int AS total,
              AVG(c.confidence) AS "averageConfidence"
         FROM commands c
        WHERE c.created_at BETWEEN $1 AND $2
        GROUP BY 1
        ORDER BY 1`,
      [from, to],
    );
    return rows.map((row) => ({
      ...row,
      averageConfidence: roundTo(Number(row.averageConfidence)),
    }));
  }
}
