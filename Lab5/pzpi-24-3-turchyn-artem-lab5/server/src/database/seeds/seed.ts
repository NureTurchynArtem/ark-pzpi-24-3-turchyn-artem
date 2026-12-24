import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { EntityManager } from 'typeorm';
import { normalizeKeywords } from '../../actions/catalog-rules';
import { encryptText, sha256 } from '../../common/utils/crypto.util';
import dataSource from '../data-source';
import {
  Action,
  ActionKeyword,
  ActionParameter,
  AuditLog,
  Command,
  CommandParameter,
  CommandStatus,
  Device,
  DeviceEvent,
  DeviceEventType,
  Locale,
  MeasurementSystem,
  ParameterType,
  RecognitionSource,
  RiskLevel,
  Role,
  RoleCode,
  Session,
  User,
} from '../entities';

/**
 * Ключ апаратного помічника HB-0001. Для розгорнутого сервера задається
 * власний ключ, бо демонстраційний опубліковано в репозиторії.
 */
const DEMO_DEVICE_KEY =
  process.env.SEED_DEVICE_KEY ??
  'dk_demo_hb0001_0000000000000000000000000000000000';

/** Спільний пароль облікових записів розгорнутого сервера */
const SEED_PASSWORD = process.env.SEED_PASSWORD;

/** Тестовий обліковий запис */
interface UserSeed {
  email: string;
  password: string;
  fullName: string;
  role: RoleCode;
  locale: Locale;
  measurementSystem: MeasurementSystem;
}

const DEMO_USERS: UserSeed[] = [
  {
    email: 'admin@example.com',
    password: 'Admin123!',
    fullName: 'Ірина Коваленко',
    role: RoleCode.SYSTEM_ADMIN,
    locale: Locale.UK,
    measurementSystem: MeasurementSystem.METRIC,
  },
  {
    email: 'catalog@example.com',
    password: 'Catalog123!',
    fullName: 'Максим Бондар',
    role: RoleCode.CATALOG_ADMIN,
    locale: Locale.UK,
    measurementSystem: MeasurementSystem.METRIC,
  },
  {
    email: 'operator@example.com',
    password: 'Operator123!',
    fullName: 'Андрій Мельник',
    role: RoleCode.OPERATOR,
    locale: Locale.UK,
    measurementSystem: MeasurementSystem.METRIC,
  },
  {
    email: 'courier@example.com',
    password: 'Courier123!',
    fullName: 'Olha Shevchenko',
    role: RoleCode.OPERATOR,
    locale: Locale.EN,
    measurementSystem: MeasurementSystem.IMPERIAL,
  },
];

/** Опис дії каталогу для наповнення бази даних */
interface ActionSeed {
  code: string;
  nameUk: string;
  nameEn: string;
  riskLevel: RiskLevel;
  roles: RoleCode[];
  keywords: string[];
  parameters: Array<Partial<ActionParameter>>;
}

const DEMO_ACTIONS: ActionSeed[] = [
  {
    code: 'order.mark_delivered',
    nameUk: 'Позначити замовлення доставленим',
    nameEn: 'Mark order as delivered',
    riskLevel: RiskLevel.MEDIUM,
    roles: [RoleCode.OPERATOR, RoleCode.SYSTEM_ADMIN],
    keywords: ['доставлено', 'доставив', 'доставка', 'вручено', 'delivered'],
    parameters: [
      {
        code: 'orderId',
        nameUk: 'Номер замовлення',
        nameEn: 'Order number',
        type: ParameterType.INTEGER,
        minValue: 1,
      },
    ],
  },
  {
    code: 'stock.set_quantity',
    nameUk: 'Змінити кількість товару',
    nameEn: 'Set item quantity',
    riskLevel: RiskLevel.MEDIUM,
    roles: [RoleCode.OPERATOR],
    keywords: ['кількість', 'залишок', 'склад', 'штук', 'stock', 'quantity'],
    parameters: [
      {
        code: 'sku',
        nameUk: 'Артикул',
        nameEn: 'SKU',
        type: ParameterType.STRING,
      },
      {
        code: 'quantity',
        nameUk: 'Кількість',
        nameEn: 'Quantity',
        type: ParameterType.INTEGER,
        unit: 'pcs',
        minValue: 0,
        maxValue: 10000,
      },
    ],
  },
  {
    code: 'timer.start',
    nameUk: 'Запустити таймер робіт',
    nameEn: 'Start work timer',
    riskLevel: RiskLevel.LOW,
    roles: [RoleCode.OPERATOR],
    keywords: ['таймер', 'запусти', 'засічи', 'хвилин', 'timer', 'minutes'],
    parameters: [
      {
        code: 'minutes',
        nameUk: 'Тривалість',
        nameEn: 'Duration',
        type: ParameterType.INTEGER,
        unit: 'min',
        minValue: 1,
        maxValue: 480,
      },
    ],
  },
  {
    code: 'note.create',
    nameUk: 'Додати нотатку',
    nameEn: 'Add note',
    riskLevel: RiskLevel.LOW,
    roles: [RoleCode.OPERATOR, RoleCode.SYSTEM_ADMIN],
    keywords: ['нотатку', 'нотатка', 'запиши', 'додай', 'note', 'write'],
    parameters: [
      {
        code: 'text',
        nameUk: 'Текст нотатки',
        nameEn: 'Note text',
        type: ParameterType.STRING,
      },
    ],
  },
  {
    code: 'order.cancel',
    nameUk: 'Скасувати замовлення',
    nameEn: 'Cancel order',
    riskLevel: RiskLevel.HIGH,
    roles: [RoleCode.SYSTEM_ADMIN],
    keywords: ['скасуй', 'скасувати', 'відміни', 'cancel'],
    parameters: [
      {
        code: 'orderId',
        nameUk: 'Номер замовлення',
        nameEn: 'Order number',
        type: ParameterType.INTEGER,
        minValue: 1,
      },
      {
        code: 'reason',
        nameUk: 'Причина',
        nameEn: 'Reason',
        type: ParameterType.STRING,
        isRequired: false,
      },
    ],
  },
  {
    code: 'parcel.set_weight',
    nameUk: 'Вказати вагу посилки',
    nameEn: 'Set parcel weight',
    riskLevel: RiskLevel.LOW,
    roles: [RoleCode.OPERATOR],
    keywords: ['вага', 'важить', 'посилка', 'посилки', 'weight', 'parcel'],
    parameters: [
      {
        code: 'weight',
        nameUk: 'Вага',
        nameEn: 'Weight',
        type: ParameterType.NUMBER,
        unit: 'kg',
        minValue: 0.1,
        maxValue: 50,
      },
    ],
  },
  {
    code: 'vehicle.refuel',
    nameUk: 'Записати заправку автомобіля',
    nameEn: 'Log vehicle refuelling',
    riskLevel: RiskLevel.LOW,
    roles: [RoleCode.OPERATOR],
    keywords: ['заправка', 'заправив', 'пальне', 'літрів', 'fuel', 'refuel'],
    parameters: [
      {
        code: 'volume',
        nameUk: 'Обсяг пального',
        nameEn: 'Fuel volume',
        type: ParameterType.NUMBER,
        unit: 'l',
        minValue: 1,
        maxValue: 200,
      },
      {
        code: 'odometer',
        nameUk: 'Показник одометра',
        nameEn: 'Odometer reading',
        type: ParameterType.INTEGER,
        unit: 'km',
        minValue: 0,
        maxValue: 2000000,
        isRequired: false,
      },
    ],
  },
];

/** Історична команда оператора для статистики та оцінки відхилень */
interface HistorySeed {
  action: string;
  values: Record<string, string>;
  status: CommandStatus;
  daysAgo: number;
  latencyMs: number;
  source: RecognitionSource;
  confidence: number;
}

/**
 * Історія за останні два тижні: типова кількість товару 8–20 шт., тому
 * значення на зразок 5000 буде оцінено як сильне відхилення
 */
const HISTORY: HistorySeed[] = [
  ['10', 13, 2100],
  ['12', 12, 1800],
  ['15', 11, 2600],
  ['8', 10, 1500],
  ['20', 9, 3900],
  ['11', 8, 2200],
  ['14', 6, 1700],
  ['9', 5, 2400],
  ['13', 3, 2000],
  ['16', 2, 2900],
].map(([quantity, daysAgo, latencyMs], index) => ({
  action: 'stock.set_quantity',
  values: { sku: `SKU-${100 + index}`, quantity: String(quantity) },
  status: CommandStatus.EXECUTED,
  daysAgo: Number(daysAgo),
  latencyMs: Number(latencyMs),
  source: index % 3 === 0 ? RecognitionSource.KEYWORDS : RecognitionSource.LLM,
  confidence: index % 3 === 0 ? 0.71 : 0.94,
}));
HISTORY.push(
  ...[
    ['timer.start', { minutes: '30' }, 12, 900, CommandStatus.EXECUTED],
    ['timer.start', { minutes: '15' }, 9, 1100, CommandStatus.EXECUTED],
    ['timer.start', { minutes: '45' }, 4, 800, CommandStatus.EXECUTED],
    ['timer.start', { minutes: '20' }, 1, 1000, CommandStatus.EXECUTED],
    [
      'order.mark_delivered',
      { orderId: '10398' },
      11,
      3200,
      CommandStatus.EXECUTED,
    ],
    [
      'order.mark_delivered',
      { orderId: '10411' },
      7,
      2800,
      CommandStatus.EXECUTED,
    ],
    [
      'order.mark_delivered',
      { orderId: '10425' },
      4,
      4100,
      CommandStatus.FAILED,
    ],
    [
      'order.mark_delivered',
      { orderId: '10440' },
      2,
      3500,
      CommandStatus.EXECUTED,
    ],
    [
      'note.create',
      { text: 'Перевірити холодильник' },
      6,
      1300,
      CommandStatus.EXECUTED,
    ],
    [
      'note.create',
      { text: 'Зателефонувати клієнту' },
      3,
      0,
      CommandStatus.CANCELLED,
    ],
    [
      'stock.set_quantity',
      { sku: 'SKU-120', quantity: '17' },
      5,
      0,
      CommandStatus.EXPIRED,
    ],
  ].map(([action, values, daysAgo, latencyMs, status]) => ({
    action: action as string,
    values: values as Record<string, string>,
    status: status as CommandStatus,
    daysAgo: daysAgo as number,
    latencyMs: latencyMs as number,
    source: RecognitionSource.LLM,
    confidence: 0.9,
  })),
);

/**
 * Повертає дату, зміщену на вказану кількість хвилин назад від поточного
 * моменту
 */
function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

/** Створює ролі та користувачів; повертає користувачів за email */
async function seedUsers(manager: EntityManager): Promise<Map<string, User>> {
  const roles = await manager.save(Role, [
    { code: RoleCode.OPERATOR, nameUk: 'Оператор', nameEn: 'Operator' },
    {
      code: RoleCode.CATALOG_ADMIN,
      nameUk: 'Адміністратор каталогу',
      nameEn: 'Catalog administrator',
    },
    {
      code: RoleCode.SYSTEM_ADMIN,
      nameUk: 'Адміністратор системи',
      nameEn: 'System administrator',
    },
  ]);
  const roleByCode = new Map(roles.map((role) => [role.code, role]));
  const users = new Map<string, User>();
  for (const seed of DEMO_USERS) {
    const user = await manager.save(User, {
      email: seed.email,
      passwordHash: await bcrypt.hash(SEED_PASSWORD ?? seed.password, 10),
      fullName: seed.fullName,
      roleId: roleByCode.get(seed.role)!.id,
      locale: seed.locale,
      measurementSystem: seed.measurementSystem,
    });
    users.set(seed.email, user);
  }
  return users;
}

/**
 * Створює каталог дозволених дій з параметрами, ролями та ключовими словами;
 * повертає дії за кодом
 */
async function seedActions(
  manager: EntityManager,
): Promise<Map<string, Action>> {
  const roles = await manager.find(Role);
  const actions = new Map<string, Action>();
  for (const seed of DEMO_ACTIONS) {
    const action = await manager.save(Action, {
      code: seed.code,
      nameUk: seed.nameUk,
      nameEn: seed.nameEn,
      riskLevel: seed.riskLevel,
      roles: roles.filter((role) => seed.roles.includes(role.code)),
    });
    action.parameters = await manager.save(
      ActionParameter,
      seed.parameters.map((parameter) => ({
        ...parameter,
        actionId: action.id,
      })),
    );
    await manager.insert(
      ActionKeyword,
      normalizeKeywords(seed.keywords).map((keyword) => ({
        actionId: action.id,
        keyword,
      })),
    );
    actions.set(seed.code, action);
  }
  return actions;
}

/** Додаткові властивості історичної команди */
interface CommandOptions {
  createdAt?: Date;
  latencyMs?: number;
  source?: RecognitionSource;
  confidence?: number;
}

/**
 * Створює команду з параметрами (значення задаються за кодами параметрів дії)
 */
async function seedCommand(
  manager: EntityManager,
  session: Session,
  action: Action,
  values: Record<string, string>,
  status: CommandStatus,
  key: string,
  options: CommandOptions = {},
): Promise<Command> {
  const createdAt = options.createdAt ?? session.startedAt;
  const isExecuted = status === CommandStatus.EXECUTED;
  const isCompleted = isExecuted || status === CommandStatus.FAILED;
  const command = await manager.save(Command, {
    sessionId: session.id,
    actionId: action.id,
    idempotencyKey: key,
    status,
    resultCode: isExecuted
      ? 'OK'
      : status === CommandStatus.FAILED
        ? 'E_TIMEOUT'
        : null,
    recognitionSource: options.source ?? RecognitionSource.MANUAL,
    confidence: options.confidence ?? 1,
    createdAt,
    completedAt: isCompleted
      ? new Date(createdAt.getTime() + (options.latencyMs ?? 1500))
      : null,
  });
  await manager.save(
    CommandParameter,
    action.parameters
      .filter((parameter) => values[parameter.code] !== undefined)
      .map((parameter) => ({
        commandId: command.id,
        parameterId: parameter.id,
        value: values[parameter.code],
      })),
  );
  return command;
}

/**
 * Створює історію команд оператора: окрема завершена сесія на кожен день
 */
async function seedHistory(
  manager: EntityManager,
  operator: User,
  actions: Map<string, Action>,
): Promise<void> {
  for (const [index, item] of HISTORY.entries()) {
    const startedAt = minutesAgo(item.daysAgo * 24 * 60 + 120 - index * 7);
    const session = await manager.save(Session, {
      userId: operator.id,
      startedAt,
      endedAt: new Date(startedAt.getTime() + 30 * 60_000),
    });
    await seedCommand(
      manager,
      session,
      actions.get(item.action)!,
      item.values,
      item.status,
      `history-${String(index + 1).padStart(4, '0')}`,
      {
        createdAt: new Date(startedAt.getTime() + 60_000),
        latencyMs: item.latencyMs,
        source: item.source,
        confidence: item.confidence,
      },
    );
  }
}

/** Наповнює базу даних демонстраційними даними для перевірки API */
async function seed(): Promise<void> {
  await dataSource.initialize();
  try {
    if ((await dataSource.getRepository(Role).count()) > 0) {
      console.log(
        'Database is already seeded. Run "npm run db:reset" to recreate it.',
      );
      return;
    }
    await dataSource.transaction(async (manager) => {
      const users = await seedUsers(manager);
      const actions = await seedActions(manager);
      const operator = users.get('operator@example.com')!;

      const device = await manager.save(Device, {
        serialNumber: 'HB-0001',
        name: 'Помічник складу №1',
        ownerId: operator.id,
        keyHash: sha256(DEMO_DEVICE_KEY),
        keyEncrypted: encryptText(DEMO_DEVICE_KEY),
        firmwareVersion: '1.0.0',
        lastSeenAt: minutesAgo(50),
      });
      const hb0002Key = `dk_${randomBytes(24).toString('hex')}`;
      await manager.save(Device, {
        serialNumber: 'HB-0002',
        name: 'Courier helper',
        ownerId: users.get('courier@example.com')!.id,
        keyHash: sha256(hb0002Key),
        keyEncrypted: encryptText(hb0002Key),
        firmwareVersion: '1.0.0',
      });

      await seedHistory(manager, operator, actions);
      const session = await manager.save(Session, {
        userId: operator.id,
        deviceId: device.id,
        startedAt: minutesAgo(60),
        endedAt: minutesAgo(50),
      });
      const timer = await seedCommand(
        manager,
        session,
        actions.get('timer.start')!,
        { minutes: '30' },
        CommandStatus.EXECUTED,
        'seed-0001',
      );
      await seedCommand(
        manager,
        session,
        actions.get('order.mark_delivered')!,
        { orderId: '10452' },
        CommandStatus.EXECUTED,
        'seed-0002',
      );
      await seedCommand(
        manager,
        session,
        actions.get('stock.set_quantity')!,
        { sku: 'SKU-778', quantity: '12' },
        CommandStatus.CANCELLED,
        'seed-0003',
      );

      const eventTypes = [
        DeviceEventType.BUTTON_SHORT,
        DeviceEventType.TOUCH_TAP,
        DeviceEventType.COMMAND_RESULT,
        DeviceEventType.ENCODER_TURN,
        DeviceEventType.BUTTON_LONG,
      ];
      await manager.save(
        DeviceEvent,
        eventTypes.map((type, index) => ({
          deviceId: device.id,
          eventUid: `HB-0001-${String(index + 1).padStart(6, '0')}`,
          seq: index + 1,
          type,
          value: type === DeviceEventType.ENCODER_TURN ? 3 : null,
          commandId: type === DeviceEventType.COMMAND_RESULT ? timer.id : null,
          occurredAt: minutesAgo(59 - index * 2),
        })),
      );
      await manager.save(AuditLog, {
        userId: users.get('admin@example.com')!.id,
        operation: 'DATABASE_SEEDED',
        entityType: 'System',
        details: 'Initial demo data',
      });
    });

    console.log('Database seeded successfully.');
    console.table(
      DEMO_USERS.map(({ email, password, role }) => ({
        email,
        password: SEED_PASSWORD ? '(SEED_PASSWORD)' : password,
        role,
      })),
    );
    if (!process.env.SEED_DEVICE_KEY) {
      console.log(`Demo device HB-0001 key (X-Device-Key): ${DEMO_DEVICE_KEY}`);
    }
  } finally {
    await dataSource.destroy();
  }
}

seed().catch((error: unknown) => {
  console.error('Seeding failed:', error);
  process.exit(1);
});
