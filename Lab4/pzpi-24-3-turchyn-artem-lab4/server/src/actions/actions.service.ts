import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { message } from '../common/i18n/i18n';
import { convertLimit, unitForSystem } from '../common/units/units';
import { Page, toPage, toSkipTake } from '../common/utils/query.util';
import {
  Action,
  ActionParameter,
  Locale,
  MeasurementSystem,
  Role,
} from '../database/entities';
import { ActionsQueryDto } from './dto/actions-query.dto';
import { CreateActionDto } from './dto/create-action.dto';
import { UpdateActionDto } from './dto/update-action.dto';
import { assertParametersValid, replaceKeywords } from './catalog-rules';

/** Одиниця та межі параметра в обраній користувачем системі мір */
export interface ParameterDisplay {
  system: MeasurementSystem;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
}

/**
 * Каталог дозволених дій: CRUD-операції з діями, їхніми параметрами, ролями та
 * ключовими словами
 */
@Injectable()
export class ActionsService {
  constructor(
    @InjectRepository(Action) private readonly actions: Repository<Action>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Повертає сторінку каталогу; список сортується за назвою обраною мовою, а
   * межі параметрів за потреби перераховуються в іншу систему мір
   */
  async findAll(query: ActionsQueryDto): Promise<Page<Action>> {
    const builder = this.actions
      .createQueryBuilder('action')
      .leftJoinAndSelect('action.parameters', 'parameter')
      .leftJoinAndSelect('action.roles', 'role')
      .leftJoinAndSelect('action.keywords', 'keyword');
    if (query.riskLevel) {
      builder.andWhere('action.riskLevel = :riskLevel', {
        riskLevel: query.riskLevel,
      });
    }
    if (query.isEnabled !== undefined) {
      builder.andWhere('action.isEnabled = :isEnabled', {
        isEnabled: query.isEnabled,
      });
    }
    if (query.roleId !== undefined) {
      // Підзапит, щоб фільтр за роллю не обрізав список ролей у відповіді
      builder.andWhere(
        'action.id IN (SELECT ar.action_id FROM action_roles ar ' +
          'WHERE ar.role_id = :roleId)',
        { roleId: query.roleId },
      );
    }
    if (query.search) {
      builder.andWhere(
        '(action.code ILIKE :search OR action.nameUk ILIKE :search ' +
          'OR action.nameEn ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }
    // Сортування за назвою обраною мовою з урахуванням правил алфавіту (ICU-
    // колація стовпця)
    const sortColumn =
      query.lang === Locale.EN ? 'action.nameEn' : 'action.nameUk';
    const { skip, take } = toSkipTake(query);
    const [items, total] = await builder
      .orderBy(sortColumn, 'ASC')
      .addOrderBy('action.id', 'ASC')
      .skip(skip)
      .take(take)
      .getManyAndCount();
    // Параметри впорядковуються в пам'яті: сортування за приєднаною таблицею
    // порушило б пагінацію
    items.forEach((action) => {
      action.parameters.sort((first, second) => first.id - second.id);
      if (query.units) {
        this.addDisplayUnits(action.parameters, query.units);
      }
    });
    return toPage([items, total], query);
  }

  /** Повертає дію з параметрами, ролями та ключовими словами або 404 */
  async findOne(id: number): Promise<Action> {
    const action = await this.actions.findOne({
      where: { id },
      relations: { parameters: true, roles: true, keywords: true },
      order: { parameters: { id: 'ASC' } },
    });
    if (!action) {
      throw new NotFoundException(message('action.notFound', { id }));
    }
    return action;
  }

  /**
   * Створює дію, її параметри, ключові слова та зв'язки з ролями в одній
   * транзакції
   */
  async create(dto: CreateActionDto, actor: AuthUser): Promise<Action> {
    assertParametersValid(dto.parameters);
    const roles = await this.findRoles(dto.roleIds);
    const actionId = await this.dataSource.transaction(async (manager) => {
      const action = await manager.save(Action, {
        code: dto.code,
        nameUk: dto.nameUk,
        nameEn: dto.nameEn,
        riskLevel: dto.riskLevel,
        isEnabled: dto.isEnabled ?? true,
        roles,
      });
      if (dto.parameters.length > 0) {
        await manager.insert(
          ActionParameter,
          dto.parameters.map((parameter) => ({
            ...parameter,
            actionId: action.id,
          })),
        );
      }
      await replaceKeywords(manager, action.id, dto.keywords);
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'ACTION_CREATED',
        entityType: 'Action',
        entityId: action.id,
        details: action.code,
      });
      return action.id;
    });
    return this.findOne(actionId);
  }

  /**
   * Оновлює назви, рівень ризику, доступність, набір ролей і (якщо передано)
   * ключові слова дії (PUT)
   */
  async update(
    id: number,
    dto: UpdateActionDto,
    actor: AuthUser,
  ): Promise<Action> {
    await this.findOne(id);
    const roles = await this.findRoles(dto.roleIds);
    await this.dataSource.transaction(async (manager) => {
      // save() з масивом roles синхронізує таблицю зв'язку action_roles
      await manager.save(Action, {
        id,
        nameUk: dto.nameUk,
        nameEn: dto.nameEn,
        riskLevel: dto.riskLevel,
        isEnabled: dto.isEnabled,
        roles,
      });
      if (dto.keywords) {
        await replaceKeywords(manager, id, dto.keywords);
      }
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'ACTION_UPDATED',
        entityType: 'Action',
        entityId: id,
      });
    });
    return this.findOne(id);
  }

  /**
   * Видаляє дію разом із параметрами; дію, яку вже використано в командах,
   * видалити не можна
   */
  async remove(id: number, actor: AuthUser): Promise<void> {
    const action = await this.findOne(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(Action, { id });
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'ACTION_DELETED',
        entityType: 'Action',
        entityId: id,
        details: action.code,
      });
    });
  }

  /**
   * Додає до параметрів одиницю та межі в обраній системі мір, наприклад
   * 0–50 kg → 0–110,231 lb
   */
  private addDisplayUnits(
    parameters: ActionParameter[],
    system: MeasurementSystem,
  ): void {
    parameters.forEach((parameter) => {
      const unit = parameter.unit
        ? unitForSystem(parameter.unit, system)
        : null;
      const display: ParameterDisplay = {
        system,
        unit,
        minValue:
          parameter.unit && unit
            ? convertLimit(parameter.minValue, parameter.unit, unit)
            : parameter.minValue,
        maxValue:
          parameter.unit && unit
            ? convertLimit(parameter.maxValue, parameter.unit, unit)
            : parameter.maxValue,
      };
      Object.assign(parameter, { display });
    });
  }

  /** Завантажує ролі за ідентифікаторами та перевіряє, що всі вони існують */
  private async findRoles(roleIds: number[]): Promise<Role[]> {
    const uniqueIds = [...new Set(roleIds)];
    const roles = await this.roles.findBy({ id: In(uniqueIds) });
    if (roles.length !== uniqueIds.length) {
      throw new BadRequestException(message('role.someNotFound'));
    }
    return roles;
  }
}
