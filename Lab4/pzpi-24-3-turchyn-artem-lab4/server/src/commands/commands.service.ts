import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  FindOptionsWhere,
  LessThan,
  Not,
  Repository,
} from 'typeorm';
import { AuthUser } from '../auth/auth.types';
import { message } from '../common/i18n/i18n';
import { convertUnit, isConvertible } from '../common/units/units';
import {
  dateRange,
  Page,
  toPage,
  toSkipTake,
} from '../common/utils/query.util';
import { roundTo } from '../common/utils/stats.util';
import {
  Action,
  ActionParameter,
  Command,
  CommandParameter,
  CommandStatus,
  ConfirmationMode,
  Device,
  DeviceEventType,
  ParameterType,
  RecognitionSource,
  RiskFactors,
  RoleCode,
  Session,
  User,
} from '../database/entities';
import { SettingsService } from '../settings/settings.service';
import { canTransition } from './command-lifecycle';
import {
  CommandParameterValueDto,
  CreateCommandDto,
} from './dto/create-command.dto';
import { CommandsQueryDto } from './dto/commands-query.dto';
import { UpdateCommandStatusDto } from './dto/update-command-status.dto';
import { ResolvedValue, RiskService } from './risk.service';

/** Подання команди у відповідях API */
export interface CommandView {
  id: number;
  sessionId: number;
  status: CommandStatus;
  resultCode: string | null;
  requestText: string | null;
  idempotencyKey: string;
  recognitionSource: RecognitionSource;
  confidence: number;
  risk: {
    score: number | null;
    factors: RiskFactors | null;
    confirmationMode: ConfirmationMode | null;
  };
  confirmationExpiresAt: Date | null;
  deviceConfirmedAt: Date | null;
  confirmedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  action: {
    id: number;
    code: string;
    nameUk: string;
    nameEn: string;
    riskLevel: string;
  };
  parameters: Array<{
    code: string;
    type: ParameterType;
    unit: string | null;
    value: string;
  }>;
}

/** Результат створення команди: команда та ознака, чи її щойно створено */
export interface CreateCommandResult {
  command: CommandView;
  created: boolean;
}

/** Як отримано команду: спосіб розпізнавання запиту та його впевненість */
export interface Recognition {
  source: RecognitionSource;
  confidence: number;
}

/** Подія пристрою, яка може підтвердити команду */
export interface DeviceConfirmationEvent {
  type: DeviceEventType;
  value?: number | null;
  commandId?: number | null;
}

/** Команду, сформовану клієнтом без розпізнавання тексту, вважаємо точною */
const MANUAL_RECOGNITION: Recognition = {
  source: RecognitionSource.MANUAL,
  confidence: 1,
};

/** Стани, у які команду переводить лише сервер (після підтвердження або тайм-ауту) */
const SYSTEM_STATUSES = [CommandStatus.CONFIRMED, CommandStatus.EXPIRED];

/** Кінцеві стани виконання, для яких фіксується час завершення */
const COMPLETION_STATUSES = [CommandStatus.EXECUTED, CommandStatus.FAILED];

/** Зв'язки, які завантажуються разом із командою */
const COMMAND_RELATIONS = {
  action: true,
  session: true,
  parameters: { parameter: true },
} as const;

/**
 * Журнал команд: створення типізованих команд з оцінкою ризику, підтвердження
 * та керування їхнім життєвим циклом
 */
@Injectable()
export class CommandsService {
  constructor(
    @InjectRepository(Command) private readonly commands: Repository<Command>,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    @InjectRepository(Action) private readonly actions: Repository<Action>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly riskService: RiskService,
    private readonly settingsService: SettingsService,
  ) {}

  /** Повертає сторінку команд; оператор бачить лише команди власних сесій */
  async findAll(
    query: CommandsQueryDto,
    user: AuthUser,
  ): Promise<Page<CommandView>> {
    await this.expireOverdue();
    const where: FindOptionsWhere<Command> = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.actionId !== undefined) {
      where.actionId = query.actionId;
    }
    if (query.sessionId !== undefined) {
      where.sessionId = query.sessionId;
    }
    if (query.from || query.to) {
      where.createdAt = dateRange(query.from, query.to);
    }
    if (user.role === RoleCode.OPERATOR) {
      where.session = { userId: user.id };
    }
    const [items, total] = await this.commands.findAndCount({
      where,
      relations: COMMAND_RELATIONS,
      order: { createdAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    });
    return toPage([items.map((command) => this.toView(command)), total], query);
  }

  /** Повертає команду за ідентифікатором з перевіркою права доступу */
  async findOne(id: number, user: AuthUser): Promise<CommandView> {
    return this.toView(await this.loadAccessible(id, user));
  }

  /** Повертає раніше створену команду з тим самим ключем ідемпотентності */
  async findByIdempotencyKey(
    idempotencyKey: string,
    user: AuthUser,
  ): Promise<CommandView | null> {
    const existing = await this.commands.findOne({ where: { idempotencyKey } });
    return existing ? this.findOne(existing.id, user) : null;
  }

  /**
   * Створює команду: перевіряє сесію, права та параметри, оцінює ризик і
   * визначає режим підтвердження. Команда без потреби в підтвердженні одразу
   * отримує стан CONFIRMED, інша — PENDING_CONFIRMATION з обмеженим часом.
   * Повторний запит із тим самим ключем ідемпотентності повертає вже
   * створену команду замість дубліката.
   */
  async create(
    dto: CreateCommandDto,
    user: AuthUser,
    recognition: Recognition = MANUAL_RECOGNITION,
  ): Promise<CreateCommandResult> {
    const existing = await this.findByIdempotencyKey(dto.idempotencyKey, user);
    if (existing) {
      return { command: existing, created: false };
    }
    const session = await this.loadOpenSession(dto.sessionId, user);
    const action = await this.loadExecutableAction(dto.actionId, user);
    const values = this.resolveParameters(action.parameters, dto.parameters);
    const profile = await this.users.findOneByOrFail({ id: user.id });
    const risk = await this.riskService.assess({
      userId: user.id,
      timeZone: profile.timeZone,
      action,
      values,
      confidence: recognition.confidence,
    });
    const ttlSeconds = await this.settingsService.get(
      'confirmation.ttlSeconds',
    );
    const now = new Date();
    const needsConfirmation = risk.mode !== ConfirmationMode.AUTO;

    // Команда та значення її параметрів зберігаються атомарно в одній
    // транзакції
    const commandId = await this.dataSource.transaction(async (manager) => {
      const command = await manager.save(Command, {
        sessionId: session.id,
        actionId: action.id,
        idempotencyKey: dto.idempotencyKey,
        requestText: dto.requestText ?? null,
        status: needsConfirmation
          ? CommandStatus.PENDING_CONFIRMATION
          : CommandStatus.CONFIRMED,
        recognitionSource: recognition.source,
        confidence: recognition.confidence,
        riskScore: risk.score,
        riskFactors: risk.factors,
        confirmationMode: risk.mode,
        confirmationExpiresAt: needsConfirmation
          ? new Date(now.getTime() + ttlSeconds * 1000)
          : null,
        confirmedAt: needsConfirmation ? null : now,
      });
      if (values.length > 0) {
        await manager.insert(
          CommandParameter,
          values.map(({ parameter, value }) => ({
            commandId: command.id,
            parameterId: parameter.id,
            value,
          })),
        );
      }
      return command.id;
    });
    return { command: await this.findOne(commandId, user), created: true };
  }

  /**
   * Підтвердження на екрані телефона — останній крок режиму HOLD_AND_PHONE
   * після утримання датчика на пристрої
   */
  async confirmByPhone(id: number, user: AuthUser): Promise<CommandView> {
    const command = await this.loadPending(id, user);
    if (command.confirmationMode !== ConfirmationMode.HOLD_AND_PHONE) {
      throw new ConflictException(message('command.phoneNotRequired', { id }));
    }
    if (!command.deviceConfirmedAt) {
      throw new ConflictException(
        message('command.deviceConfirmationRequired'),
      );
    }
    await this.markConfirmed(id);
    return this.findOne(id, user);
  }

  /**
   * Застосовує подію апаратного помічника до команди, що очікує
   * підтвердження: дотик підтверджує режим TAP, утримання не коротше за
   * налаштований поріг — режим TAP або перший крок HOLD_AND_PHONE. Подія від
   * чужого пристрою або для іншого режиму ігнорується. Повертає true, якщо
   * стан команди змінився.
   */
  async applyDeviceEvent(
    device: Device,
    event: DeviceConfirmationEvent,
  ): Promise<boolean> {
    if (!event.commandId) {
      return false;
    }
    await this.expireOverdue();
    const command = await this.commands.findOne({
      where: { id: event.commandId },
      relations: { session: true },
    });
    const isOwnPendingCommand =
      command?.status === CommandStatus.PENDING_CONFIRMATION &&
      command.session.userId === device.ownerId;
    if (!command || !isOwnPendingCommand) {
      return false;
    }
    const holdMs = await this.settingsService.get('confirmation.holdMs');
    const isTap = event.type === DeviceEventType.TOUCH_TAP;
    const isHold =
      event.type === DeviceEventType.TOUCH_HOLD && (event.value ?? 0) >= holdMs;
    const isCancel = event.type === DeviceEventType.BUTTON_LONG;

    if (isCancel) {
      const result = await this.commands.update(
        { id: command.id, status: CommandStatus.PENDING_CONFIRMATION },
        { status: CommandStatus.CANCELLED },
      );
      return (result.affected ?? 0) > 0;
    }
    if (
      command.confirmationMode === ConfirmationMode.TAP &&
      (isTap || isHold)
    ) {
      return this.markConfirmed(command.id);
    }
    if (
      command.confirmationMode === ConfirmationMode.HOLD_AND_PHONE &&
      isHold &&
      !command.deviceConfirmedAt
    ) {
      await this.commands.update(
        { id: command.id },
        { deviceConfirmedAt: new Date() },
      );
      return true;
    }
    return false;
  }

  /**
   * Змінює стан команди відповідно до дозволених переходів життєвого циклу.
   * Стани CONFIRMED і EXPIRED встановлює лише сервер, щоб клієнт не міг
   * обійти фізичне підтвердження.
   */
  async updateStatus(
    id: number,
    dto: UpdateCommandStatusDto,
    user: AuthUser,
  ): Promise<CommandView> {
    if (SYSTEM_STATUSES.includes(dto.status)) {
      throw new ConflictException(
        message('command.systemTransition', { status: dto.status }),
      );
    }
    const command = await this.loadAccessible(id, user);
    if (!canTransition(command.status, dto.status)) {
      throw new ConflictException(
        message('command.transitionNotAllowed', {
          from: command.status,
          to: dto.status,
        }),
      );
    }
    await this.commands.update(
      { id },
      {
        status: dto.status,
        resultCode: dto.resultCode ?? command.resultCode,
        completedAt: COMPLETION_STATUSES.includes(dto.status)
          ? new Date()
          : command.completedAt,
      },
    );
    return this.findOne(id, user);
  }

  /**
   * Повертає найсвіжішу команду користувача, яка зараз очікує підтвердження
   * на апаратному помічнику (або null, якщо такої немає)
   */
  async findPendingForUser(userId: number): Promise<Command | null> {
    await this.expireOverdue();
    return this.commands.findOne({
      where: {
        status: CommandStatus.PENDING_CONFIRMATION,
        session: { userId },
      },
      relations: COMMAND_RELATIONS,
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  /**
   * Повертає команду користувача, стан якої змінився останнім і яка вже не
   * очікує підтвердження: за нею пристрій показує справжній підсумок
   */
  findLastResolvedForUser(userId: number): Promise<Command | null> {
    return this.commands.findOne({
      where: {
        status: Not(CommandStatus.PENDING_CONFIRMATION),
        session: { userId },
      },
      relations: { action: true },
      order: { updatedAt: 'DESC', id: 'DESC' },
    });
  }

  /**
   * Переводить у стан EXPIRED команди, час підтвердження яких минув
   * (ліниве оновлення перед читанням і підтвердженням)
   */
  private async expireOverdue(): Promise<void> {
    await this.commands.update(
      {
        status: CommandStatus.PENDING_CONFIRMATION,
        confirmationExpiresAt: LessThan(new Date()),
      },
      { status: CommandStatus.EXPIRED },
    );
  }

  /**
   * Атомарно підтверджує команду: умова на стан у WHERE гарантує, що
   * повторне підтвердження (повторне відтворення запиту) нічого не змінить
   */
  private async markConfirmed(id: number): Promise<boolean> {
    const result = await this.commands.update(
      { id, status: CommandStatus.PENDING_CONFIRMATION },
      { status: CommandStatus.CONFIRMED, confirmedAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  /** Завантажує команду, яка ще очікує підтвердження */
  private async loadPending(id: number, user: AuthUser): Promise<Command> {
    const command = await this.loadAccessible(id, user);
    if (command.status === CommandStatus.EXPIRED) {
      throw new ConflictException(
        message('command.confirmationExpired', { id }),
      );
    }
    if (command.status !== CommandStatus.PENDING_CONFIRMATION) {
      throw new ConflictException(message('command.notPending', { id }));
    }
    return command;
  }

  /** Завантажує команду; оператор має доступ лише до команд власних сесій */
  private async loadAccessible(id: number, user: AuthUser): Promise<Command> {
    await this.expireOverdue();
    const command = await this.commands.findOne({
      where: { id },
      relations: COMMAND_RELATIONS,
    });
    if (!command) {
      throw new NotFoundException(message('command.notFound', { id }));
    }
    if (user.role === RoleCode.OPERATOR && command.session.userId !== user.id) {
      throw new ForbiddenException(message('command.foreign'));
    }
    return command;
  }

  /** Повертає відкриту сесію поточного користувача */
  private async loadOpenSession(id: number, user: AuthUser): Promise<Session> {
    const session = await this.sessions.findOne({ where: { id } });
    if (!session) {
      throw new NotFoundException(message('session.notFound', { id }));
    }
    if (session.userId !== user.id) {
      throw new ForbiddenException(message('session.foreign'));
    }
    if (session.endedAt) {
      throw new ConflictException(message('session.alreadyEnded', { id }));
    }
    return session;
  }

  /** Повертає доступну дію, яку дозволено виконувати ролі користувача */
  private async loadExecutableAction(
    id: number,
    user: AuthUser,
  ): Promise<Action> {
    const action = await this.actions.findOne({
      where: { id },
      relations: { parameters: true, roles: true },
    });
    if (!action || !action.isEnabled) {
      throw new NotFoundException(message('action.notAvailable', { id }));
    }
    if (!action.roles.some((role) => role.code === user.role)) {
      throw new ForbiddenException(
        message('action.roleNotAllowed', {
          role: user.role,
          code: action.code,
        }),
      );
    }
    return action;
  }

  /** Зіставляє передані значення з описом параметрів дії та перевіряє їх */
  private resolveParameters(
    definitions: ActionParameter[],
    input: CommandParameterValueDto[],
  ): ResolvedValue[] {
    const byCode = new Map(
      definitions.map((definition) => [definition.code, definition]),
    );
    const codes = input.map((item) => item.code);
    const unknown = codes.filter((code) => !byCode.has(code));
    if (unknown.length > 0) {
      throw new BadRequestException(
        message('parameter.unknown', { codes: unknown.join(', ') }),
      );
    }
    if (new Set(codes).size !== codes.length) {
      throw new BadRequestException(message('parameter.duplicate'));
    }
    const missing = definitions
      .filter(
        (definition) =>
          definition.isRequired && !codes.includes(definition.code),
      )
      .map((definition) => definition.code);
    if (missing.length > 0) {
      throw new BadRequestException(
        message('parameter.missing', { codes: missing.join(', ') }),
      );
    }
    return input.map((item) => {
      const parameter = byCode.get(item.code) as ActionParameter;
      const value = this.toParameterUnit(parameter, item);
      this.assertValueMatches(parameter, value);
      return { parameter, value };
    });
  }

  /**
   * Перетворює значення, введене в іншій одиниці (наприклад, у фунтах), на
   * одиницю параметра (кілограми); цілочисельні параметри округлюються
   */
  private toParameterUnit(
    parameter: ActionParameter,
    item: CommandParameterValueDto,
  ): string {
    if (!item.unit || item.unit === parameter.unit) {
      return item.value;
    }
    if (!parameter.unit || !isConvertible(item.unit, parameter.unit)) {
      throw new BadRequestException(
        message('unit.incompatible', {
          code: parameter.code,
          from: item.unit,
          to: parameter.unit ?? '—',
        }),
      );
    }
    const numeric = Number(item.value);
    if (item.value.trim() === '' || !Number.isFinite(numeric)) {
      // Некоректне число буде відхилене перевіркою типу
      return item.value;
    }
    const converted = convertUnit(numeric, item.unit, parameter.unit);
    return String(
      parameter.type === ParameterType.INTEGER
        ? Math.round(converted)
        : roundTo(converted),
    );
  }

  /**
   * Перевіряє, що значення відповідає типу параметра та допустимому
   * діапазону
   */
  private assertValueMatches(definition: ActionParameter, value: string): void {
    if (definition.type === ParameterType.STRING) {
      return;
    }
    if (definition.type === ParameterType.BOOLEAN) {
      if (value !== 'true' && value !== 'false') {
        throw new BadRequestException(
          message('parameter.notBoolean', { code: definition.code }),
        );
      }
      return;
    }
    const numeric = Number(value);
    const isNumber = value.trim() !== '' && Number.isFinite(numeric);
    if (
      !isNumber ||
      (definition.type === ParameterType.INTEGER && !Number.isInteger(numeric))
    ) {
      throw new BadRequestException(
        message('parameter.wrongType', {
          code: definition.code,
          type: definition.type.toLowerCase(),
        }),
      );
    }
    const belowMin =
      definition.minValue !== null && numeric < definition.minValue;
    const aboveMax =
      definition.maxValue !== null && numeric > definition.maxValue;
    if (belowMin || aboveMax) {
      throw new BadRequestException(
        message('parameter.outOfRange', {
          code: definition.code,
          min: definition.minValue ?? '-inf',
          max: definition.maxValue ?? '+inf',
        }),
      );
    }
  }

  /** Перетворює сутність команди на подання для відповіді API */
  private toView(command: Command): CommandView {
    return {
      id: command.id,
      sessionId: command.sessionId,
      status: command.status,
      resultCode: command.resultCode,
      requestText: command.requestText,
      idempotencyKey: command.idempotencyKey,
      recognitionSource: command.recognitionSource,
      confidence: command.confidence,
      risk: {
        score: command.riskScore,
        factors: command.riskFactors,
        confirmationMode: command.confirmationMode,
      },
      confirmationExpiresAt: command.confirmationExpiresAt,
      deviceConfirmedAt: command.deviceConfirmedAt,
      confirmedAt: command.confirmedAt,
      completedAt: command.completedAt,
      createdAt: command.createdAt,
      updatedAt: command.updatedAt,
      action: {
        id: command.action.id,
        code: command.action.code,
        nameUk: command.action.nameUk,
        nameEn: command.action.nameEn,
        riskLevel: command.action.riskLevel,
      },
      parameters: command.parameters.map((item) => ({
        code: item.parameter.code,
        type: item.parameter.type,
        unit: item.parameter.unit,
        value: item.value,
      })),
    };
  }
}
