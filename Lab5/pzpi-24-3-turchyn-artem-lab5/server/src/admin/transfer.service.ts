import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  assertParametersValid,
  replaceKeywords,
} from '../actions/catalog-rules';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { message } from '../common/i18n/i18n';
import {
  Action,
  ActionParameter,
  ParameterType,
  RiskLevel,
  Role,
  RoleCode,
} from '../database/entities';
import { SettingKey } from '../settings/settings.definitions';
import { SettingsService } from '../settings/settings.service';
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  ImportActionDto,
  ImportDataDto,
} from './dto/import-data.dto';

/** Дія каталогу у файлі експорту */
interface ExportedAction {
  code: string;
  nameUk: string;
  nameEn: string;
  riskLevel: RiskLevel;
  isEnabled: boolean;
  roles: RoleCode[];
  keywords: string[];
  parameters: Array<{
    code: string;
    nameUk: string;
    nameEn: string;
    type: ParameterType;
    unit: string | null;
    minValue: number | null;
    maxValue: number | null;
    isRequired: boolean;
  }>;
}

/** Вміст файлу експорту каталогу дій і налаштувань */
export interface DataExport {
  format: string;
  version: number;
  exportedAt: string;
  actions: ExportedAction[];
  settings: Record<string, unknown>;
}

/** Підсумок імпорту */
export interface ImportResult {
  actionsCreated: number;
  actionsUpdated: number;
  parametersCreated: number;
  parametersUpdated: number;
  settingsUpdated: number;
}

/**
 * Експорт та імпорт каталогу дозволених дій і системних налаштувань у форматі
 * JSON (перенесення конфігурації між серверами, резерв налаштувань)
 */
@Injectable()
export class TransferService {
  constructor(
    @InjectRepository(Action) private readonly actions: Repository<Action>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    private readonly dataSource: DataSource,
    private readonly settingsService: SettingsService,
    private readonly auditService: AuditService,
  ) {}

  /** Формує файл експорту: усі дії з параметрами, ролями, ключовими словами */
  async exportData(): Promise<DataExport> {
    const actions = await this.actions.find({
      relations: { parameters: true, roles: true, keywords: true },
      order: { id: 'ASC', parameters: { id: 'ASC' } },
    });
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      actions: actions.map((action) => ({
        code: action.code,
        nameUk: action.nameUk,
        nameEn: action.nameEn,
        riskLevel: action.riskLevel,
        isEnabled: action.isEnabled,
        roles: action.roles.map((role) => role.code),
        keywords: action.keywords.map((item) => item.keyword),
        parameters: action.parameters.map((parameter) => ({
          code: parameter.code,
          nameUk: parameter.nameUk,
          nameEn: parameter.nameEn,
          type: parameter.type,
          unit: parameter.unit,
          minValue: parameter.minValue,
          maxValue: parameter.maxValue,
          isRequired: parameter.isRequired,
        })),
      })),
      settings: await this.settingsService.getValues(),
    };
  }

  /**
   * Імпортує каталог і налаштування в одній транзакції: дії шукаються за
   * кодом (оновлення або створення), параметри — за кодом у межах дії.
   * Параметри, відсутні у файлі, не видаляються, бо на них можуть посилатися
   * збережені команди.
   */
  async importData(dto: ImportDataDto, actor: AuthUser): Promise<ImportResult> {
    dto.actions.forEach((action) => assertParametersValid(action.parameters));
    const settings = Object.entries(dto.settings ?? {});
    settings.forEach(([key, value]) =>
      this.settingsService.assertValid(key, value),
    );
    const rolesByCode = new Map(
      (await this.roles.find()).map((role) => [role.code, role]),
    );
    const result: ImportResult = {
      actionsCreated: 0,
      actionsUpdated: 0,
      parametersCreated: 0,
      parametersUpdated: 0,
      settingsUpdated: 0,
    };
    await this.dataSource.transaction(async (manager) => {
      for (const item of dto.actions) {
        await this.importAction(manager, item, rolesByCode, result);
      }
      for (const [key, value] of settings) {
        await this.settingsService.save(
          manager,
          key as SettingKey,
          value,
          actor.id,
        );
        result.settingsUpdated += 1;
      }
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'DATA_IMPORTED',
        entityType: 'Catalog',
        details: JSON.stringify(result),
      });
    });
    this.settingsService.invalidate();
    return result;
  }

  /** Створює або оновлює одну дію разом із ролями, ключовими словами та параметрами */
  private async importAction(
    manager: EntityManager,
    item: ImportActionDto,
    rolesByCode: Map<RoleCode, Role>,
    result: ImportResult,
  ): Promise<void> {
    const roles = item.roles.map((code) => rolesByCode.get(code));
    if (roles.some((role) => !role)) {
      throw new BadRequestException(message('role.someNotFound'));
    }
    const existing = await manager.findOne(Action, {
      where: { code: item.code },
      relations: { parameters: true },
    });
    const action = await manager.save(Action, {
      id: existing?.id,
      code: item.code,
      nameUk: item.nameUk,
      nameEn: item.nameEn,
      riskLevel: item.riskLevel,
      isEnabled: item.isEnabled,
      roles: roles as Role[],
    });
    if (existing) {
      result.actionsUpdated += 1;
    } else {
      result.actionsCreated += 1;
    }
    await replaceKeywords(manager, action.id, item.keywords);
    for (const parameter of item.parameters) {
      const values = {
        nameUk: parameter.nameUk,
        nameEn: parameter.nameEn,
        type: parameter.type,
        unit: parameter.unit ?? null,
        minValue: parameter.minValue ?? null,
        maxValue: parameter.maxValue ?? null,
        isRequired: parameter.isRequired ?? true,
      };
      const current = existing?.parameters.find(
        (candidate) => candidate.code === parameter.code,
      );
      if (current) {
        await manager.update(ActionParameter, { id: current.id }, values);
        result.parametersUpdated += 1;
      } else {
        await manager.insert(ActionParameter, {
          ...values,
          code: parameter.code,
          actionId: action.id,
        });
        result.parametersCreated += 1;
      }
    }
  }
}
