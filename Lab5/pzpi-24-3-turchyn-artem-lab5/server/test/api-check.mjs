/**
 * Автоматизована перевірка REST API на запущеному сервері.
 * Запуск: npm run test:api (сервер має працювати на http://localhost:3000).
 * Кожна перевірка надсилає HTTP-запит і порівнює код відповіді з очікуваним,
 * а перевірки бізнес-логіки додатково порівнюють вміст відповіді.
 * Тимчасові записи отримують унікальні значення, тому скрипт можна
 * запускати повторно без перестворення бази даних.
 */
import { execFileSync } from 'node:child_process';
import { createHash, createHmac, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE_URL = process.env.API_URL ?? 'http://localhost:3000/api';
// Для розгорнутого сервера ключ і пароль задаються змінними середовища
const DEVICE_KEY =
  process.env.SEED_DEVICE_KEY ??
  'dk_demo_hb0001_0000000000000000000000000000000000';
const PASSWORD = process.env.SEED_PASSWORD;
const STAMP = Date.now();
const results = [];

/** Надсилає запит до API, виводить результат і повертає тіло відповіді */
async function check(title, expected, method, path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'Accept-Language': options.lang ?? 'uk',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.deviceKey) {
    headers['X-Device-Key'] = options.deviceKey;
  }
  if (options.headers) {
    Object.assign(headers, options.headers);
  }
  const rawBody = options.body ? JSON.stringify(options.body) : undefined;
  if (options.signedDevice) {
    const {
      serial = 'HB-0001',
      key = DEVICE_KEY,
      timestamp = Math.floor(Date.now() / 1000),
      nonce,
      tamperSignature = false,
    } = options.signedDevice;
    const fullPath = `/api${path.split('?')[0]}`;
    const bodyHash = createHash('sha256')
      .update(rawBody ?? '')
      .digest('hex');
    const canonical = `${method.toUpperCase()}\n${fullPath}\n${timestamp}\n${nonce}\n${bodyHash}`;
    let signature = createHmac('sha256', key).update(canonical).digest('hex');
    if (tamperSignature) {
      signature = '0'.repeat(64);
    }
    headers['X-Device-Serial'] = serial;
    headers['X-Device-Timestamp'] = String(timestamp);
    headers['X-Device-Nonce'] = String(nonce);
    headers['X-Device-Signature'] = signature;
  }
  const response = await fetch(BASE_URL + path, {
    method,
    headers,
    body: rawBody,
  });
  const text = await response.text();
  const passed = response.status === expected;
  results.push(passed);
  const mark = passed ? 'OK  ' : 'FAIL';
  console.log(
    `${mark} ${response.status} ${method.padEnd(6)} ${path.slice(0, 34).padEnd(34)} ${title}`,
  );
  return text ? JSON.parse(text) : null;
}

/** Перевіряє умову щодо вмісту відповіді */
function assert(title, condition) {
  results.push(Boolean(condition));
  console.log(`${condition ? 'OK  ' : 'FAIL'}     ${''.padEnd(41)} ${title}`);
}

/** Виконує вхід і повертає JWT-токен */
async function login(email, password) {
  const data = await check(`вхід ${email}`, 200, 'POST', '/auth/login', {
    body: { email, password: PASSWORD ?? password },
  });
  return data.accessToken;
}

/** Повертає стандартний поріг утримання, на який розраховано перевірки */
async function resetHoldThreshold(admin) {
  await fetch(`${BASE_URL}/settings/confirmation.holdMs`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${admin}`,
    },
    body: JSON.stringify({ value: 1500 }),
  });
}

/** Подія апаратного помічника з унікальним ідентифікатором */
function deviceEvent(type, commandId, value, index) {
  return {
    deviceKey: DEVICE_KEY,
    body: {
      eventUid: `LAB3-${STAMP}-${index}`,
      seq: 5000 + index,
      type,
      value,
      commandId,
      occurredAt: new Date().toISOString(),
    },
  };
}

/**
 * Створює самопідписаний сертифікат утилітою openssl і ключ іншої пари;
 * повертає null, якщо openssl недоступний
 */
function createTestCertificate() {
  const directory = mkdtempSync(join(tmpdir(), 'cert-'));
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '90',
        '-subj',
        '/CN=localhost',
        '-keyout',
        join(directory, 'key.pem'),
        '-out',
        join(directory, 'cert.pem'),
      ],
      { stdio: 'ignore' },
    );
    const otherKey = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    }).privateKey.export({ type: 'pkcs8', format: 'pem' });
    return {
      cert: readFileSync(join(directory, 'cert.pem'), 'utf8'),
      key: readFileSync(join(directory, 'key.pem'), 'utf8'),
      otherKey,
    };
  } catch {
    return null;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Перевірки серверної частини з лабораторної роботи № 2 */
async function checkLab2(admin, catalog, operator) {
  // Користувачі: CRUD і обмеження цілісності
  await check('оператор не бачить користувачів', 403, 'GET', '/users', {
    token: operator,
  });
  const email = `tester.${STAMP}@example.com`;
  const user = await check('створити користувача', 201, 'POST', '/users', {
    token: admin,
    body: {
      email,
      password: 'Tester123!',
      fullName: 'Тест Тестенко',
      roleId: 1,
    },
  });
  await check('дублікат email', 409, 'POST', '/users', {
    token: admin,
    body: { email, password: 'Tester123!', fullName: 'Дублікат', roleId: 1 },
  });
  await check('неіснуюча роль', 400, 'POST', '/users', {
    token: admin,
    body: {
      email: `x.${STAMP}@example.com`,
      password: 'Tester123!',
      fullName: 'X',
      roleId: 99,
    },
  });
  await check('знайти користувача', 200, 'GET', `/users/${user.id}`, {
    token: admin,
  });
  await check('оновити користувача', 200, 'PUT', `/users/${user.id}`, {
    token: admin,
    body: {
      fullName: 'Тест Тестенко',
      roleId: 1,
      locale: 'en',
      timeZone: 'Europe/London',
      isActive: true,
    },
  });
  await check('користувач з історією', 409, 'DELETE', '/users/3', {
    token: admin,
  });
  await check('видалити користувача', 204, 'DELETE', `/users/${user.id}`, {
    token: admin,
  });
  await check('видалений користувач', 404, 'GET', `/users/${user.id}`, {
    token: admin,
  });

  // Апаратні помічники
  const device = await check(
    'зареєструвати пристрій',
    201,
    'POST',
    '/devices',
    {
      token: admin,
      body: {
        serialNumber: `HB-T${STAMP % 1000000}`,
        name: 'Тестовий помічник',
      },
    },
  );
  await check('відкликати ключ', 200, 'PATCH', `/devices/${device.id}/revoke`, {
    token: admin,
  });
  await check('подія з відкликаним ключем', 401, 'POST', '/device/events', {
    deviceKey: device.deviceKey,
    body: {
      eventUid: 'x',
      seq: 1,
      type: 'BUTTON_SHORT',
      occurredAt: new Date().toISOString(),
    },
  });
  await check('видалити пристрій', 204, 'DELETE', `/devices/${device.id}`, {
    token: admin,
  });

  // Каталог дозволених дій
  await check('каталог дій', 200, 'GET', '/actions?lang=uk', {
    token: operator,
  });
  const action = await check('створити дію', 201, 'POST', '/actions', {
    token: catalog,
    body: {
      code: `test.action_${STAMP}`,
      nameUk: 'Тестова дія',
      nameEn: 'Test action',
      riskLevel: 'LOW',
      roleIds: [1],
      keywords: ['тест'],
      parameters: [
        {
          code: 'count',
          nameUk: 'Кількість',
          nameEn: 'Count',
          type: 'INTEGER',
          minValue: 1,
          maxValue: 10,
        },
      ],
    },
  });
  await check('оператор не змінює каталог', 403, 'POST', '/actions', {
    token: operator,
    body: {
      code: 'x.y',
      nameUk: 'X',
      nameEn: 'X',
      riskLevel: 'LOW',
      roleIds: [1],
      parameters: [],
    },
  });
  await check('оновити дію', 200, 'PUT', `/actions/${action.id}`, {
    token: catalog,
    body: {
      nameUk: 'Тестова дія 2',
      nameEn: 'Test action 2',
      riskLevel: 'MEDIUM',
      isEnabled: true,
      roleIds: [1, 3],
    },
  });
  await check('дія, використана в командах', 409, 'DELETE', '/actions/1', {
    token: catalog,
  });
  await check('видалити дію', 204, 'DELETE', `/actions/${action.id}`, {
    token: catalog,
  });

  // Сесія та команди оператора
  const session = await check('відкрити сесію', 201, 'POST', '/sessions', {
    token: operator,
    body: { deviceId: 1 },
  });
  const commandBody = {
    sessionId: session.id,
    actionId: 2,
    idempotencyKey: `check-${STAMP}`,
    requestText: 'зміни кількість SKU-778 на дванадцять',
    parameters: [
      { code: 'sku', value: 'SKU-778' },
      { code: 'quantity', value: '12' },
    ],
  };
  const command = await check('створити команду', 201, 'POST', '/commands', {
    token: operator,
    body: commandBody,
  });
  await check('повтор ключа ідемпотентності', 200, 'POST', '/commands', {
    token: operator,
    body: commandBody,
  });
  await check('значення поза діапазоном', 400, 'POST', '/commands', {
    token: operator,
    body: {
      ...commandBody,
      idempotencyKey: `check-${STAMP}-2`,
      parameters: [
        { code: 'sku', value: 'SKU-1' },
        { code: 'quantity', value: '20000' },
      ],
    },
  });
  await check('дія не дозволена ролі', 403, 'POST', '/commands', {
    token: operator,
    body: {
      sessionId: session.id,
      actionId: 5,
      idempotencyKey: `check-${STAMP}-3`,
      parameters: [{ code: 'orderId', value: '1' }],
    },
  });
  // Команду середнього ризику підтверджує дотик на апаратному помічнику
  await check(
    'дотик підтверджує команду',
    200,
    'POST',
    '/device/events',
    deviceEvent('TOUCH_TAP', command.id, null, 0),
  );
  for (const status of ['DISPATCHED', 'EXECUTED']) {
    await check(
      `стан ${status}`,
      200,
      'PATCH',
      `/commands/${command.id}/status`,
      {
        token: operator,
        body: { status, resultCode: status === 'EXECUTED' ? 'OK' : undefined },
      },
    );
  }
  await check(
    'недопустимий перехід стану',
    409,
    'PATCH',
    `/commands/${command.id}/status`,
    {
      token: operator,
      body: { status: 'CREATED' },
    },
  );
  await check('журнал команд', 200, 'GET', '/commands?status=EXECUTED', {
    token: operator,
  });

  // Події від IoT-клієнта з дедуплікацією
  const events = [1, 2].map((index) => ({
    eventUid: `CHECK-${STAMP}-${index}`,
    seq: 1000 + index,
    type: index === 1 ? 'TOUCH_TAP' : 'COMMAND_RESULT',
    commandId: command.id,
    occurredAt: new Date().toISOString(),
  }));
  const batch = await check(
    'пакет подій',
    200,
    'POST',
    '/device/events/batch',
    {
      deviceKey: DEVICE_KEY,
      body: { events },
    },
  );
  const repeat = await check(
    'повтор пакета',
    200,
    'POST',
    '/device/events/batch',
    {
      deviceKey: DEVICE_KEY,
      body: { events },
    },
  );
  console.log(
    `     прийнято ${batch.accepted}, дублікатів при повторі ${repeat.duplicates}`,
  );
  await check('подія без ключа', 401, 'POST', '/device/events', {
    body: events[0],
  });
  await check('журнал подій пристрою', 200, 'GET', '/devices/1/events', {
    token: admin,
  });

  // Завершення сесії та журнал аудиту
  await check('завершити сесію', 200, 'PATCH', `/sessions/${session.id}/end`, {
    token: operator,
  });
  await check('команда в завершеній сесії', 409, 'POST', '/commands', {
    token: operator,
    body: { ...commandBody, idempotencyKey: `check-${STAMP}-4` },
  });
  await check('журнал аудиту', 200, 'GET', '/audit-logs', { token: admin });
}

/** Розпізнавання запитів, оцінка ризику та підтвердження команд */
async function checkBusinessLogic(operator, catalogItems) {
  const session = await check('відкрити сесію ЛР3', 201, 'POST', '/sessions', {
    token: operator,
    body: { deviceId: 1 },
  });
  const intent = (text, key) => ({
    token: operator,
    body: {
      sessionId: session.id,
      text,
      idempotencyKey: `${key}-${STAMP}`,
    },
  });
  const low = await check(
    'запит дії низького ризику',
    201,
    'POST',
    '/intents',
    intent('запусти таймер на 15 хвилин', 'lab3-low'),
  );
  assert(
    'таймер виконується без підтвердження (AUTO)',
    low.command.status === 'CONFIRMED' &&
      low.command.risk.confirmationMode === 'AUTO',
  );
  const tap = await check(
    'запит дії середнього ризику',
    201,
    'POST',
    '/intents',
    intent('зміни кількість SKU-778 на 12', 'lab3-tap'),
  );
  assert(
    'звичайна кількість потребує дотику (TAP)',
    tap.command.risk.confirmationMode === 'TAP',
  );
  const hold = await check(
    'незвично велика кількість',
    201,
    'POST',
    '/intents',
    intent('зміни кількість SKU-778 на 5000', 'lab3-hold'),
  );
  assert(
    'викид за медіаною і MAD → утримання й телефон (HOLD_AND_PHONE)',
    hold.command.risk.confirmationMode === 'HOLD_AND_PHONE' &&
      hold.command.risk.factors.deviation === 1,
  );
  await check(
    'запит поза каталогом',
    422,
    'POST',
    '/intents',
    intent('розкажи анекдот', 'lab3-none'),
  );
  await check(
    'повтор ключа ідемпотентності',
    200,
    'POST',
    '/intents',
    intent('запусти таймер на 15 хвилин', 'lab3-low'),
  );

  await check(
    'клієнт не може сам підтвердити',
    409,
    'PATCH',
    `/commands/${tap.command.id}/status`,
    { token: operator, body: { status: 'CONFIRMED' } },
  );
  const tapResult = await check(
    'дотик на пристрої',
    200,
    'POST',
    '/device/events',
    deviceEvent('TOUCH_TAP', tap.command.id, null, 1),
  );
  assert('дотик підтвердив команду', tapResult.confirmations === 1);
  await check(
    'телефон без утримання датчика',
    409,
    'POST',
    `/commands/${hold.command.id}/confirm`,
    { token: operator },
  );
  await check(
    'утримання датчика 2 с',
    200,
    'POST',
    '/device/events',
    deviceEvent('TOUCH_HOLD', hold.command.id, 2000, 2),
  );
  const confirmed = await check(
    'підтвердження на телефоні',
    200,
    'POST',
    `/commands/${hold.command.id}/confirm`,
    { token: operator },
  );
  assert('команду підтверджено', confirmed.status === 'CONFIRMED');
  await check(
    'повторне підтвердження',
    409,
    'POST',
    `/commands/${hold.command.id}/confirm`,
    { token: operator },
  );

  const parcel = catalogItems.find((item) => item.code === 'parcel.set_weight');
  const weightCommand = await check('вага у фунтах', 201, 'POST', '/commands', {
    token: operator,
    body: {
      sessionId: session.id,
      actionId: parcel.id,
      idempotencyKey: `lab3-lb-${STAMP}`,
      parameters: [{ code: 'weight', value: '11', unit: 'lb' }],
    },
  });
  assert(
    '11 lb збережено як 4.99 kg',
    weightCommand.parameters[0].value === '4.99',
  );
  await check('несумісна одиниця', 400, 'POST', '/commands', {
    token: operator,
    body: {
      sessionId: session.id,
      actionId: parcel.id,
      idempotencyKey: `lab3-l-${STAMP}`,
      parameters: [{ code: 'weight', value: '11', unit: 'l' }],
    },
  });
  await check(
    'завершити сесію ЛР3',
    200,
    'PATCH',
    `/sessions/${session.id}/end`,
    {
      token: operator,
    },
  );
}

/** Локалізація, інтернаціоналізація та системи мір */
async function checkLocalization(admin, operator) {
  const uk = await check(
    'повідомлення українською',
    404,
    'GET',
    '/users/999999',
    {
      token: admin,
    },
  );
  assert('текст українською', uk.message === 'Користувача 999999 не знайдено');
  const en = await check(
    'повідомлення англійською',
    404,
    'GET',
    '/users/999999',
    {
      token: admin,
      lang: 'en',
    },
  );
  assert('текст англійською', en.message === 'User 999999 not found');
  await check('довідник локалей', 200, 'GET', '/locales');
  const us = await check(
    'каталог в американській системі мір',
    200,
    'GET',
    '/actions?units=US&limit=100',
    { token: operator },
  );
  const weight = us.items.find((item) => item.code === 'parcel.set_weight')
    ?.parameters[0].display;
  assert(
    '50 kg → 110.231 lb',
    weight?.unit === 'lb' && weight.maxValue === 110.231,
  );
  const imperial = await check(
    'каталог у британській системі мір',
    200,
    'GET',
    '/actions?units=IMPERIAL&limit=100',
    { token: operator },
  );
  const volume = imperial.items.find((item) => item.code === 'vehicle.refuel')
    ?.parameters[0].display;
  assert(
    '200 l → 43.994 британських галонів',
    volume?.unit === 'gal_uk' && volume.maxValue === 43.994,
  );
  return us.items;
}

/** Налаштування, аналітика, експорт та імпорт, резервні копії, сертифікати */
async function checkAdministration(admin, operator) {
  await check('налаштування', 200, 'GET', '/settings', { token: admin });
  await check(
    'оператор не змінює налаштування',
    403,
    'PUT',
    '/settings/confirmation.ttlSeconds',
    { token: operator, body: { value: 60 } },
  );
  await check('сума ваг не дорівнює 1', 400, 'PUT', '/settings/risk.weights', {
    token: admin,
    body: {
      value: {
        base: 0.5,
        deviation: 0.5,
        uncertainty: 0.5,
        userErrors: 0,
        offHours: 0,
      },
    },
  });
  await check('невідоме налаштування', 404, 'PUT', '/settings/unknown.key', {
    token: admin,
    body: { value: 1 },
  });
  await check(
    'змінити час підтвердження',
    200,
    'PUT',
    '/settings/confirmation.ttlSeconds',
    { token: admin, body: { value: 90 } },
  );

  const stats = await check(
    'статистика команд',
    200,
    'GET',
    '/analytics/commands',
    {
      token: admin,
    },
  );
  assert(
    'є медіана та 95-й процентиль часу виконання',
    stats.byAction.some(
      (item) => item.medianMs !== null && item.p95Ms !== null,
    ),
  );
  await check(
    'оператор не бачить статистику',
    403,
    'GET',
    '/analytics/commands',
    {
      token: operator,
    },
  );
  await check('стан системи', 200, 'GET', '/admin/status', { token: admin });

  const exported = await check(
    'експорт каталогу й налаштувань',
    200,
    'GET',
    '/admin/export',
    {
      token: admin,
    },
  );
  const imported = await check(
    'імпорт того самого файлу',
    200,
    'POST',
    '/admin/import',
    {
      token: admin,
      body: exported,
    },
  );
  assert(
    'дії оновлено, нових не створено',
    imported.actionsCreated === 0 &&
      imported.actionsUpdated === exported.actions.length,
  );
  await check('файл іншого формату', 400, 'POST', '/admin/import', {
    token: admin,
    body: { ...exported, format: 'other' },
  });

  const backup = await check(
    'створити резервну копію',
    201,
    'POST',
    '/admin/backups',
    {
      token: admin,
    },
  );
  await check('список резервних копій', 200, 'GET', '/admin/backups', {
    token: admin,
  });
  await check(
    'недопустиме ім’я файлу',
    404,
    'GET',
    '/admin/backups/..%2Fpasswd',
    {
      token: admin,
    },
  );
  const restored = await check(
    'відновити з резервної копії',
    200,
    'POST',
    `/admin/backups/${backup.name}/restore`,
    { token: admin },
  );
  assert('відновлено команди', restored.rows.commands > 0);
  await check(
    'повернути час підтвердження',
    200,
    'PUT',
    '/settings/confirmation.ttlSeconds',
    { token: admin, body: { value: 60 } },
  );

  const pems = createTestCertificate();
  if (pems) {
    const certificate = await check(
      'завантажити сертифікат',
      201,
      'POST',
      '/admin/certificates',
      {
        token: admin,
        body: {
          name: `test-${STAMP}`,
          certificatePem: pems.cert,
          privateKeyPem: pems.key,
        },
      },
    );
    assert('сертифікат має закритий ключ', certificate.hasPrivateKey === true);
    await check('ключ від іншої пари', 400, 'POST', '/admin/certificates', {
      token: admin,
      body: {
        name: `bad-${STAMP}`,
        certificatePem: pems.cert,
        privateKeyPem: pems.otherKey,
      },
    });
    await check('список сертифікатів', 200, 'GET', '/admin/certificates', {
      token: admin,
    });
    await check(
      'видалити сертифікат',
      204,
      'DELETE',
      `/admin/certificates/${certificate.id}`,
      {
        token: admin,
      },
    );
  } else {
    console.log(
      '     openssl не знайдено — завантаження сертифіката пропущено',
    );
  }
  await check('некоректний сертифікат', 400, 'POST', '/admin/certificates', {
    token: admin,
    body: {
      name: 'broken',
      certificatePem:
        '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----',
    },
  });
}

/** Права суб'єктів персональних даних (GDPR) */
async function checkPersonalData(admin, operator) {
  const email = `gdpr.${STAMP}@example.com`;
  const subject = await check(
    'користувач для перевірки GDPR',
    201,
    'POST',
    '/users',
    {
      token: admin,
      body: { email, password: 'Gdpr12345!', fullName: 'Тест Гдпр', roleId: 1 },
    },
  );
  const data = await check(
    'вивантажити персональні дані',
    200,
    'GET',
    `/users/${subject.id}/personal-data`,
    { token: admin },
  );
  assert('вивантаження містить профіль', data.profile.email === email);
  const anonymized = await check(
    'анонімізувати користувача',
    200,
    'POST',
    `/users/${subject.id}/anonymize`,
    { token: admin },
  );
  assert('email замінено', anonymized.email.startsWith('anonymized-'));
  await check(
    'повторна анонімізація',
    409,
    'POST',
    `/users/${subject.id}/anonymize`,
    {
      token: admin,
    },
  );
  await check('вхід анонімізованого користувача', 401, 'POST', '/auth/login', {
    body: { email, password: 'Gdpr12345!' },
  });
  await check('власні персональні дані', 200, 'GET', '/auth/me/personal-data', {
    token: operator,
  });
}

/** Перевірки взаємодії із сервером для IoT-клієнта (лабораторна робота № 4) */
async function checkIoTClient(admin, operator) {
  // Лічильник зростає разом із часом, як у прошивці, тому перевірка працює,
  // навіть коли той самий пристрій запущено в симуляторі
  let nonce = 0;
  const nextNonce = () => (nonce = Math.max(nonce + 1, Date.now()));

  // 1. Синхронізація стану з HMAC-SHA256 підписом (ключ мережею не передається)
  const usedNonce = nextNonce();
  const state = await check(
    'стан пристрою з HMAC-підписом',
    200,
    'GET',
    '/device/state',
    { signedDevice: { nonce: usedNonce } },
  );
  assert(
    'стан містить конфігурацію і швидкі дії',
    state.device.serialNumber === 'HB-0001' &&
      state.config.holdMs === 1500 &&
      Array.isArray(state.quickActions) &&
      state.quickActions.length > 0,
  );

  // 2. Захист від повторного відтворення та підробки підпису
  await check(
    'повтор того самого nonce (replay)',
    401,
    'GET',
    '/device/state',
    { signedDevice: { nonce: usedNonce } },
  );
  await check('підроблений підпис HMAC', 401, 'GET', '/device/state', {
    signedDevice: { nonce: nextNonce(), tamperSignature: true },
  });
  await check('прострочена часова мітка (10 хв)', 401, 'GET', '/device/state', {
    signedDevice: {
      nonce: nextNonce(),
      timestamp: Math.floor(Date.now() / 1000) - 600,
    },
  });

  // 3. Телеметрія з підписом і перевірка її збереження в реєстрі пристроїв
  const telAck = await check(
    'надсилання телеметрії пристрою',
    200,
    'POST',
    '/device/telemetry',
    {
      signedDevice: { nonce: nextNonce() },
      body: {
        batteryPct: 86.4,
        batteryVoltageMv: 4035,
        rssiDbm: -57.2,
        rssiQuality: 85,
        firmwareVersion: '1.1.0',
        uptimeSec: 120,
        freeHeapBytes: 192000,
        bufferedEvents: 0,
        fsmState: 'IDLE',
        touchBaseline: 310.5,
        srttMs: 145.0,
      },
    },
  );
  assert('телеметрію прийнято', telAck.accepted === true);
  const dev = await check(
    'телеметрія в картці пристрою',
    200,
    'GET',
    '/devices/1',
    {
      token: admin,
    },
  );
  assert(
    'заряд і версію прошивки оновлено',
    dev.telemetry?.batteryPct === 86.4 && dev.firmwareVersion === '1.1.0',
  );

  // 4. Виявлення активної команди через /device/state і скасування через BUTTON_LONG
  const session = await check('відкрити сесію ЛР4', 201, 'POST', '/sessions', {
    token: operator,
    body: { deviceId: 1 },
  });
  const pending = await check(
    'створити команду для опитування пристроєм',
    201,
    'POST',
    '/intents',
    {
      token: operator,
      body: {
        sessionId: session.id,
        text: 'зміни кількість SKU-778 на 12',
        idempotencyKey: `lab4-cancel-${STAMP}`,
      },
    },
  );
  const stateWithPending = await check(
    'пристрій бачить команду в стані PENDING',
    200,
    'GET',
    '/device/state',
    { signedDevice: { nonce: nextNonce() } },
  );
  assert(
    'pendingCommand відповідає створеній команді',
    stateWithPending.pendingCommand?.id === pending.command.id &&
      stateWithPending.pendingCommand.confirmationMode === 'TAP',
  );
  const cancelRes = await check(
    'скасування команди довгим натисканням кнопки',
    200,
    'POST',
    '/device/events',
    {
      signedDevice: { nonce: nextNonce() },
      body: {
        eventUid: `LAB4-CANCEL-${STAMP}`,
        seq: 7001,
        type: 'BUTTON_LONG',
        commandId: pending.command.id,
        occurredAt: new Date().toISOString(),
      },
    },
  );
  assert('подію скасування застосовано', cancelRes.confirmations === 1);
  const cancelledCmd = await check(
    'перевірка стану CANCELLED',
    200,
    'GET',
    `/commands/${pending.command.id}`,
    { token: operator },
  );
  assert('команда скасована', cancelledCmd.status === 'CANCELLED');
  const stateAfterCancel = await check(
    'стан пристрою після скасування',
    200,
    'GET',
    '/device/state',
    { signedDevice: { nonce: nextNonce() } },
  );
  assert(
    'пристрій отримує справжній підсумок команди',
    stateAfterCancel.pendingCommand === null &&
      stateAfterCancel.lastCommand?.id === pending.command.id &&
      stateAfterCancel.lastCommand.status === 'CANCELLED',
  );

  // Запуск швидкої дії, вибраної енкодером
  const timer = state.quickActions.find((item) => item.code === 'timer.start');
  assert(
    'швидка дія містить межі та типове значення параметра',
    timer?.parameter.min === 1 &&
      timer.parameter.max === 480 &&
      timer.parameter.defaultValue >= 1,
  );
  const quickAction = {
    actionId: timer.id,
    value: 25,
    idempotencyKey: `lab4-quick-${STAMP}`,
  };
  const runQuickAction = (title, expected, body) =>
    check(title, expected, 'POST', '/device/quick-actions', {
      signedDevice: { nonce: nextNonce() },
      body,
    });
  const started = await runQuickAction('запуск швидкої дії', 201, quickAction);
  const repeated = await runQuickAction(
    'повтор швидкої дії з тим самим ключем',
    201,
    quickAction,
  );
  assert(
    'повтор не створює дубліката команди',
    started.created === true &&
      repeated.created === false &&
      repeated.commandId === started.commandId,
  );
  await runQuickAction('значення поза межами параметра', 400, {
    ...quickAction,
    value: 9999,
    idempotencyKey: `lab4-range-${STAMP}`,
  });
  await runQuickAction('дія без числового параметра', 400, {
    ...quickAction,
    actionId: 4,
    idempotencyKey: `lab4-text-${STAMP}`,
  });

  // 5. Оновлення налаштувань пристрою з сервера (device.defaults) і режим обов’язкового підпису
  const updatedDefaults = {
    pollActiveMs: 2000,
    pollIdleMs: 6000,
    sleepTimeoutSec: 90,
    touchZThreshold: 5.0,
    touchHysteresis: 0.55,
    encoderStep: 2,
    ledBrightness: 200,
    requireSignature: true,
  };
  await check(
    'оновити device.defaults з вимогою підпису',
    200,
    'PUT',
    '/settings/device.defaults',
    { token: admin, body: { value: updatedDefaults } },
  );
  await check(
    'запит без підпису відхилено (requireSignature=true)',
    401,
    'GET',
    '/device/state',
    { deviceKey: DEVICE_KEY },
  );
  const syncedState = await check(
    'пристрій отримує оновлені налаштування',
    200,
    'GET',
    '/device/state',
    { signedDevice: { nonce: nextNonce() } },
  );
  assert(
    'оновлені параметри дійшли до пристрою',
    syncedState.config.pollActiveMs === 2000 &&
      syncedState.config.touchZThreshold === 5.0 &&
      syncedState.config.ledBrightness === 200,
  );
  assert(
    'версія налаштувань зросла після зміни',
    syncedState.configVersion > state.configVersion,
  );

  // Повертаємо налаштування за замовчуванням і закриваємо сесію
  await check(
    'повернути device.defaults',
    200,
    'PUT',
    '/settings/device.defaults',
    {
      token: admin,
      body: {
        value: {
          pollActiveMs: 1000,
          pollIdleMs: 8000,
          sleepTimeoutSec: 60,
          touchZThreshold: 4.5,
          touchHysteresis: 0.6,
          encoderStep: 1,
          ledBrightness: 180,
          requireSignature: false,
        },
      },
    },
  );
  await check(
    'завершити сесію ЛР4',
    200,
    'PATCH',
    `/sessions/${session.id}/end`,
    {
      token: operator,
    },
  );
}

async function main() {
  console.log(`Перевірка API: ${BASE_URL}\n`);
  await check('стан сервера та БД', 200, 'GET', '/health');

  // Автентифікація та ролі
  const admin = await login('admin@example.com', 'Admin123!');
  const catalog = await login('catalog@example.com', 'Catalog123!');
  const operator = await login('operator@example.com', 'Operator123!');
  await check('невірний пароль', 401, 'POST', '/auth/login', {
    body: { email: 'admin@example.com', password: 'WrongPass1!' },
  });
  await check('запит без токена', 401, 'GET', '/auth/me');
  await check('профіль', 200, 'GET', '/auth/me', { token: operator });
  await check('довідник ролей', 200, 'GET', '/roles', { token: operator });
  await resetHoldThreshold(admin);

  await checkLab2(admin, catalog, operator);
  console.log('\n--- Лабораторна робота № 3 ---');
  const catalogItems = await checkLocalization(admin, operator);
  await checkBusinessLogic(operator, catalogItems);
  await checkAdministration(admin, operator);
  await checkPersonalData(admin, operator);
  console.log('\n--- Лабораторна робота № 4 (IoT-клієнт) ---');
  await checkIoTClient(admin, operator);

  const passed = results.filter(Boolean).length;
  console.log(`\nУспішно: ${passed} з ${results.length}`);
  process.exitCode = passed === results.length ? 0 : 1;
}

main().catch((error) => {
  console.error('Перевірку перервано:', error.message);
  process.exitCode = 1;
});
