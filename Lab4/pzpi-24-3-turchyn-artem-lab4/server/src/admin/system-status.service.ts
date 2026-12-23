import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { appConfig } from '../config/app.config';
import { SettingsService } from '../settings/settings.service';
import { BackupsService } from './backups.service';
import { CertificatesService } from './certificates.service';

const BYTES_IN_MEGABYTE = 1024 * 1024;

/** Показники стану системи для моніторингу адміністратором */
export interface SystemStatus {
  time: string;
  uptimeSeconds: number;
  memoryMb: number;
  nodeVersion: string;
  database: { sizeMb: number; rows: Record<string, number> };
  activity: {
    activeSessions: number;
    pendingCommands: number;
    devicesOnline: number;
    commandsLast24h: number;
  };
  backups: { count: number; lastBackupAt: Date | null };
  certificates: { total: number; expiringSoon: number; expired: number };
  llm: {
    enabled: boolean;
    configured: boolean;
    model: string;
    baseUrl: string;
  };
}

/** Рядок зведеного запиту лічильників (bigint драйвер повертає рядком) */
type CountersRow = Record<string, string | number>;

/** Моніторинг: стан сервера, бази даних, активність користувачів і пристроїв */
@Injectable()
export class SystemStatusService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settingsService: SettingsService,
    private readonly backupsService: BackupsService,
    private readonly certificatesService: CertificatesService,
  ) {}

  /** Збирає показники стану системи */
  async getStatus(): Promise<SystemStatus> {
    const [counters, backups, certificates, llm] = await Promise.all([
      this.loadCounters(),
      this.backupsService.findAll(),
      this.certificatesService.findAll(),
      this.settingsService.get('llm'),
    ]);
    const count = (key: string): number => Number(counters[key]);
    return {
      time: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / BYTES_IN_MEGABYTE),
      nodeVersion: process.version,
      database: {
        sizeMb:
          Math.round((count('databaseBytes') / BYTES_IN_MEGABYTE) * 10) / 10,
        rows: {
          users: count('users'),
          devices: count('devices'),
          actions: count('actions'),
          commands: count('commands'),
          deviceEvents: count('deviceEvents'),
          auditLogs: count('auditLogs'),
        },
      },
      activity: {
        activeSessions: count('activeSessions'),
        pendingCommands: count('pendingCommands'),
        devicesOnline: count('devicesOnline'),
        commandsLast24h: count('commandsLast24h'),
      },
      backups: {
        count: backups.length,
        lastBackupAt: backups[0]?.createdAt ?? null,
      },
      certificates: {
        total: certificates.length,
        expiringSoon: certificates.filter(
          (item) => item.state === 'EXPIRING_SOON',
        ).length,
        expired: certificates.filter((item) => item.state === 'EXPIRED').length,
      },
      llm: {
        enabled: llm.enabled,
        configured: appConfig.llm.apiKey.length > 0,
        model: llm.model,
        baseUrl: appConfig.llm.baseUrl,
      },
    };
  }

  /** Розмір бази даних і лічильники записів одним запитом */
  private async loadCounters(): Promise<CountersRow> {
    const [row]: CountersRow[] = await this.dataSource.query(
      `SELECT pg_database_size(current_database()) AS "databaseBytes",
              (SELECT COUNT(*) FROM users) AS users,
              (SELECT COUNT(*) FROM devices) AS devices,
              (SELECT COUNT(*) FROM actions) AS actions,
              (SELECT COUNT(*) FROM commands) AS commands,
              (SELECT COUNT(*) FROM device_events) AS "deviceEvents",
              (SELECT COUNT(*) FROM audit_logs) AS "auditLogs",
              (SELECT COUNT(*) FROM sessions
                WHERE ended_at IS NULL) AS "activeSessions",
              (SELECT COUNT(*) FROM commands
                WHERE status = 'PENDING_CONFIRMATION'
                  AND confirmation_expires_at > now()) AS "pendingCommands",
              (SELECT COUNT(*) FROM devices
                WHERE status = 'ACTIVE'
                  AND last_seen_at > now() - interval '5 minutes')
                AS "devicesOnline",
              (SELECT COUNT(*) FROM commands
                WHERE created_at > now() - interval '24 hours')
                AS "commandsLast24h"`,
    );
    return row;
  }
}
