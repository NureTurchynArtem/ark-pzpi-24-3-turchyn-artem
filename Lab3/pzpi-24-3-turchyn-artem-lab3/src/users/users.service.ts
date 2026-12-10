import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { DataSource, FindOptionsWhere, ILike, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { message } from '../common/i18n/i18n';
import { Page, toPage, toSkipTake } from '../common/utils/query.util';
import {
  AuditLog,
  Command,
  Device,
  Role,
  Session,
  User,
} from '../database/entities';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersQueryDto } from './dto/users-query.dto';

/** Кількість раундів хешування bcrypt */
const PASSWORD_SALT_ROUNDS = 10;

/** Усі персональні дані користувача у машиночитному вигляді (GDPR, ст. 15, 20) */
export interface PersonalDataExport {
  exportedAt: string;
  profile: User;
  devices: Device[];
  sessions: Session[];
  commands: Array<{
    id: number;
    createdAt: Date;
    status: string;
    action: string;
    requestText: string | null;
    parameters: Record<string, string>;
  }>;
  auditRecords: AuditLog[];
}

/** CRUD-операції з користувачами, довідник ролей і права суб'єктів даних */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    @InjectRepository(Command) private readonly commands: Repository<Command>,
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Повертає сторінку користувачів з фільтрами за роллю, активністю та
   * пошуковим рядком
   */
  async findAll(query: UsersQueryDto): Promise<Page<User>> {
    const filter: FindOptionsWhere<User> = {};
    if (query.roleId !== undefined) {
      filter.roleId = query.roleId;
    }
    if (query.isActive !== undefined) {
      filter.isActive = query.isActive;
    }
    // Масив умов означає OR: збіг за email або за ПІБ
    const where = query.search
      ? [
          { ...filter, email: ILike(`%${query.search}%`) },
          { ...filter, fullName: ILike(`%${query.search}%`) },
        ]
      : filter;
    const result = await this.users.findAndCount({
      where,
      relations: { role: true },
      order: { id: 'ASC' },
      ...toSkipTake(query),
    });
    return toPage(result, query);
  }

  /** Повертає користувача за ідентифікатором або помилку 404 */
  async findOne(id: number): Promise<User> {
    const user = await this.users.findOne({
      where: { id },
      relations: { role: true },
    });
    if (!user) {
      throw new NotFoundException(message('user.notFound', { id }));
    }
    return user;
  }

  /** Створює користувача; пароль зберігається лише у вигляді хешу bcrypt */
  async create(dto: CreateUserDto, actor: AuthUser): Promise<User> {
    const passwordHash = await bcrypt.hash(dto.password, PASSWORD_SALT_ROUNDS);
    const userId = await this.dataSource.transaction(async (manager) => {
      const user = await manager.save(User, {
        email: dto.email.toLowerCase(),
        passwordHash,
        fullName: dto.fullName,
        roleId: dto.roleId,
        locale: dto.locale,
        timeZone: dto.timeZone,
        measurementSystem: dto.measurementSystem,
      });
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'USER_CREATED',
        entityType: 'User',
        entityId: user.id,
        details: user.email,
      });
      return user.id;
    });
    return this.findOne(userId);
  }

  /** Повністю оновлює редаговані поля користувача (PUT) */
  async update(id: number, dto: UpdateUserDto, actor: AuthUser): Promise<User> {
    await this.findOne(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.update(
        User,
        { id },
        {
          fullName: dto.fullName,
          roleId: dto.roleId,
          locale: dto.locale,
          timeZone: dto.timeZone,
          measurementSystem: dto.measurementSystem,
          isActive: dto.isActive,
        },
      );
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'USER_UPDATED',
        entityType: 'User',
        entityId: id,
      });
    });
    return this.findOne(id);
  }

  /**
   * Видаляє користувача; користувача з історією сесій видалити не можна (ON
   * DELETE RESTRICT) — для нього передбачено анонімізацію
   */
  async remove(id: number, actor: AuthUser): Promise<void> {
    if (id === actor.id) {
      throw new BadRequestException(message('user.cannotDeleteSelf'));
    }
    const user = await this.findOne(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(User, { id });
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'USER_DELETED',
        entityType: 'User',
        entityId: id,
        details: user.email,
      });
    });
  }

  /**
   * Вивантажує всі персональні дані користувача: профіль, пристрої, сесії,
   * команди з текстами запитів і дії в журналі аудиту (право доступу та право
   * на перенесення даних)
   */
  async exportPersonalData(id: number): Promise<PersonalDataExport> {
    const profile = await this.findOne(id);
    const [devices, sessions, commands, auditRecords] = await Promise.all([
      this.devices.find({ where: { ownerId: id }, order: { id: 'ASC' } }),
      this.sessions.find({
        where: { userId: id },
        order: { startedAt: 'ASC' },
      }),
      this.commands.find({
        where: { session: { userId: id } },
        relations: { action: true, parameters: { parameter: true } },
        order: { createdAt: 'ASC' },
      }),
      this.auditLogs.find({
        where: { userId: id },
        order: { createdAt: 'ASC' },
      }),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      profile,
      devices,
      sessions,
      commands: commands.map((command) => ({
        id: command.id,
        createdAt: command.createdAt,
        status: command.status,
        action: command.action.code,
        requestText: command.requestText,
        parameters: Object.fromEntries(
          command.parameters.map((item) => [item.parameter.code, item.value]),
        ),
      })),
      auditRecords,
    };
  }

  /**
   * Анонімізує користувача (право на видалення): замінює email і ПІБ,
   * блокує вхід, видаляє тексти запитів і email з журналу аудиту, звільняє
   * закріплені пристрої. Знеособлена історія команд зберігається для
   * статистики та цілісності журналу.
   */
  async anonymize(id: number, actor: AuthUser): Promise<User> {
    if (id === actor.id) {
      throw new BadRequestException(message('user.cannotAnonymizeSelf'));
    }
    const user = await this.findOne(id);
    if (user.anonymizedAt) {
      throw new ConflictException(message('user.alreadyAnonymized', { id }));
    }
    // Новий випадковий пароль, якого ніхто не знає, унеможливлює вхід
    const passwordHash = await bcrypt.hash(
      randomBytes(32).toString('hex'),
      PASSWORD_SALT_ROUNDS,
    );
    await this.dataSource.transaction(async (manager) => {
      await manager.update(
        User,
        { id },
        {
          email: `anonymized-${id}@example.invalid`,
          fullName: `Anonymized user #${id}`,
          passwordHash,
          isActive: false,
          anonymizedAt: new Date(),
        },
      );
      await manager
        .createQueryBuilder()
        .update(Command)
        .set({ requestText: null })
        .where('session_id IN (SELECT id FROM sessions WHERE user_id = :id)', {
          id,
        })
        .execute();
      await manager.update(Device, { ownerId: id }, { ownerId: null });
      await manager
        .createQueryBuilder()
        .update(AuditLog)
        .set({ details: () => "replace(details, :email, '[anonymized]')" })
        .where('position(:email in details) > 0')
        .setParameter('email', user.email)
        .execute();
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'USER_ANONYMIZED',
        entityType: 'User',
        entityId: id,
      });
    });
    return this.findOne(id);
  }

  /** Повертає довідник ролей */
  findAllRoles(): Promise<Role[]> {
    return this.roles.find({ order: { id: 'ASC' } });
  }
}
