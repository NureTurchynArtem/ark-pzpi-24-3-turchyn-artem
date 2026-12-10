import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { mkdir, readdir, readFile, stat, writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { message } from '../common/i18n/i18n';
import { sha256 } from '../common/utils/crypto.util';
import { appConfig } from '../config/app.config';
import { User } from '../database/entities';
import { SettingsService } from '../settings/settings.service';

/** Ознака формату файлу резервної копії */
const BACKUP_FORMAT = 'allowed-actions-backup';

/** Таблиці в порядку відновлення: батьківські перед дочірніми */
const BACKUP_TABLES = [
  'roles',
  'users',
  'devices',
  'actions',
  'action_parameters',
  'action_roles',
  'action_keywords',
  'sessions',
  'commands',
  'command_parameters',
  'device_events',
  'audit_logs',
  'system_settings',
  'certificates',
] as const;

/** Таблиці з ключем SERIAL, лічильник яких оновлюється після відновлення */
const SERIAL_TABLES = [
  'roles',
  'users',
  'devices',
  'actions',
  'action_parameters',
  'sessions',
  'commands',
  'device_events',
  'audit_logs',
  'certificates',
];

/** Ім'я файлу, наприклад backup-2026-12-09T18-40-12-345Z.json */
const BACKUP_NAME_PATTERN = /^backup-[0-9TZ-]+\.json$/;
/** Кількість рядків в одному INSERT під час відновлення */
const INSERT_BATCH_SIZE = 500;

type TableRows = Array<Record<string, unknown>>;

/** Відомості про файл резервної копії */
export interface BackupInfo {
  name: string;
  sizeBytes: number;
  createdAt: Date;
}

/** Результат відновлення: кількість відновлених рядків у кожній таблиці */
export interface RestoreResult {
  name: string;
  createdAt: string;
  rows: Record<string, number>;
}

/** Вміст файлу резервної копії */
interface BackupFile {
  format: string;
  schemaVersion: string;
  createdAt: string;
  checksum: string;
  tables: Record<string, TableRows>;
}

/**
 * Резервне копіювання та відновлення бази даних і налаштувань. Копія — це
 * узгоджений знімок усіх таблиць (транзакція REPEATABLE READ) у форматі JSON
 * з контрольною сумою SHA-256 і версією схеми БД.
 */
@Injectable()
export class BackupsService {
  private readonly directory = resolve(appConfig.backups.directory);

  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly settingsService: SettingsService,
  ) {}

  /** Створює резервну копію всіх таблиць */
  async create(actor: AuthUser): Promise<BackupInfo> {
    const tables = await this.dataSource.transaction(
      'REPEATABLE READ',
      async (manager) => {
        const snapshot: Record<string, TableRows> = {};
        for (const table of BACKUP_TABLES) {
          snapshot[table] = await manager.query(
            `SELECT * FROM "${table}" ORDER BY 1`,
          );
        }
        return snapshot;
      },
    );
    const createdAt = new Date().toISOString();
    const backup: BackupFile = {
      format: BACKUP_FORMAT,
      schemaVersion: await this.schemaVersion(),
      createdAt,
      checksum: sha256(JSON.stringify(tables)),
      tables,
    };
    const name = `backup-${createdAt.replace(/[:.]/g, '-')}.json`;
    await mkdir(this.directory, { recursive: true });
    // Копія містить хеші паролів, тому доступна лише власнику файлу
    await writeFile(join(this.directory, name), JSON.stringify(backup), {
      mode: 0o600,
    });
    await this.dataSource.transaction((manager) =>
      this.auditService.log(manager, {
        userId: actor.id,
        operation: 'BACKUP_CREATED',
        entityType: 'Backup',
        details: name,
      }),
    );
    return this.info(name);
  }

  /** Повертає список резервних копій від нових до старих */
  async findAll(): Promise<BackupInfo[]> {
    await mkdir(this.directory, { recursive: true });
    const names = (await readdir(this.directory)).filter((name) =>
      BACKUP_NAME_PATTERN.test(name),
    );
    const backups = await Promise.all(names.map((name) => this.info(name)));
    return backups.sort(
      (first, second) => second.createdAt.getTime() - first.createdAt.getTime(),
    );
  }

  /** Повертає шлях до файлу копії для завантаження */
  async getFilePath(name: string): Promise<string> {
    await this.info(name);
    return this.resolvePath(name);
  }

  /**
   * Відновлює базу даних з копії в одній транзакції: очищує таблиці,
   * вставляє рядки в порядку залежностей і оновлює лічильники ключів.
   * Перед відновленням перевіряються контрольна сума та версія схеми.
   */
  async restore(name: string, actor: AuthUser): Promise<RestoreResult> {
    const backup = await this.readBackup(name);
    if (backup.schemaVersion !== (await this.schemaVersion())) {
      throw new ConflictException(message('backup.schemaMismatch'));
    }
    const columns = await this.tableColumns();
    await this.dataSource.transaction(async (manager) => {
      const tableList = BACKUP_TABLES.map((table) => `"${table}"`).join(', ');
      await manager.query(`TRUNCATE ${tableList} RESTART IDENTITY CASCADE`);
      for (const table of BACKUP_TABLES) {
        await this.insertRows(
          manager,
          table,
          backup.tables[table] ?? [],
          columns.get(table) ?? new Map<string, string>(),
        );
      }
      for (const table of SERIAL_TABLES) {
        await manager.query(
          `SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), ` +
            `COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM "${table}"`,
        );
      }
      // Автора запису вказуємо, лише якщо він є у відновлених даних
      const actorExists = await manager.existsBy(User, { id: actor.id });
      await this.auditService.log(manager, {
        userId: actorExists ? actor.id : null,
        operation: 'BACKUP_RESTORED',
        entityType: 'Backup',
        details: name,
      });
    });
    this.settingsService.invalidate();
    return {
      name,
      createdAt: backup.createdAt,
      rows: Object.fromEntries(
        BACKUP_TABLES.map((table) => [
          table,
          backup.tables[table]?.length ?? 0,
        ]),
      ),
    };
  }

  /** Читає файл копії та перевіряє формат і контрольну суму */
  private async readBackup(name: string): Promise<BackupFile> {
    const path = await this.getFilePath(name);
    let backup: BackupFile;
    try {
      backup = JSON.parse(await readFile(path, 'utf8')) as BackupFile;
    } catch {
      throw new BadRequestException(message('backup.corrupted'));
    }
    const isValid =
      backup.format === BACKUP_FORMAT &&
      typeof backup.tables === 'object' &&
      sha256(JSON.stringify(backup.tables)) === backup.checksum;
    if (!isValid) {
      throw new BadRequestException(message('backup.corrupted'));
    }
    return backup;
  }

  /**
   * Вставляє рядки таблиці пакетами. Назви стовпців перевіряються за схемою
   * БД, тому зі зміненого файлу не можна виконати довільний SQL.
   */
  private async insertRows(
    manager: EntityManager,
    table: string,
    rows: TableRows,
    columnTypes: Map<string, string>,
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const columns = Object.keys(rows[0]);
    if (columns.some((column) => !columnTypes.has(column))) {
      throw new BadRequestException(message('backup.corrupted'));
    }
    const columnList = columns.map((column) => `"${column}"`).join(', ');
    for (let start = 0; start < rows.length; start += INSERT_BATCH_SIZE) {
      const parameters: unknown[] = [];
      const tuples = rows.slice(start, start + INSERT_BATCH_SIZE).map((row) => {
        const placeholders = columns.map((column) => {
          parameters.push(toSqlValue(row[column], columnTypes.get(column)));
          return `$${parameters.length}`;
        });
        return `(${placeholders.join(', ')})`;
      });
      await manager.query(
        `INSERT INTO "${table}" (${columnList}) VALUES ${tuples.join(', ')}`,
        parameters,
      );
    }
  }

  /** Типи стовпців усіх таблиць схеми public: таблиця → (стовпець → тип) */
  private async tableColumns(): Promise<Map<string, Map<string, string>>> {
    const rows: Array<{ table: string; column: string; type: string }> =
      await this.dataSource.query(
        `SELECT table_name AS "table", column_name AS "column",
                data_type AS "type"
           FROM information_schema.columns
          WHERE table_schema = 'public'`,
      );
    const columns = new Map<string, Map<string, string>>();
    rows.forEach(({ table, column, type }) => {
      const tableColumns = columns.get(table) ?? new Map<string, string>();
      tableColumns.set(column, type);
      columns.set(table, tableColumns);
    });
    return columns;
  }

  /** Остання виконана міграція — версія схеми бази даних */
  private async schemaVersion(): Promise<string> {
    const rows: Array<{ name: string }> = await this.dataSource.query(
      'SELECT name FROM typeorm_migrations ORDER BY id DESC LIMIT 1',
    );
    return rows[0]?.name ?? 'none';
  }

  private async info(name: string): Promise<BackupInfo> {
    try {
      const stats = await stat(this.resolvePath(name));
      return { name, sizeBytes: stats.size, createdAt: stats.mtime };
    } catch {
      throw new NotFoundException(message('backup.notFound', { name }));
    }
  }

  /** Шлях до файлу копії; ім'я перевіряється, щоб не вийти за межі каталогу */
  private resolvePath(name: string): string {
    if (!BACKUP_NAME_PATTERN.test(name)) {
      throw new NotFoundException(message('backup.notFound', { name }));
    }
    return join(this.directory, name);
  }
}

/** Значення JSON-стовпців передаються як рядок JSON, решта — як є */
function toSqlValue(value: unknown, type?: string): unknown {
  const isJson = type === 'json' || type === 'jsonb';
  return isJson && value !== null ? JSON.stringify(value) : value;
}
