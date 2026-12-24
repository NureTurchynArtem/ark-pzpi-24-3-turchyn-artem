'use strict';

/**
 * Тестовий клієнт адміністрування: працює лише через REST API серверної
 * частини, мова інтерфейсу передається серверу в заголовку Accept-Language
 */

/** Тексти інтерфейсу українською та англійською мовами */
const TEXTS = {
  uk: {
    title: 'Allowed Actions — тестовий клієнт',
    language: 'Мова',
    logout: 'Вийти',
    login: 'Вхід',
    signIn: 'Увійти',
    demoAccounts: 'Демонстраційні облікові записи:',
    tabIntent: 'Запит → команда',
    tabCatalog: 'Каталог',
    tabStats: 'Статистика',
    tabAdmin: 'Адміністрування',
    tabUsers: 'Користувачі (GDPR)',
    tabAudit: 'Журнал аудиту',
    intentTitle: 'Голосовий запит → типізована команда',
    deviceId: 'Пристрій',
    openSession: 'Відкрити сесію',
    session: 'Сесія',
    recognize: 'Розпізнати',
    recentCommands: 'Останні команди',
    refresh: 'Оновити',
    catalogTitle: 'Каталог дозволених дій',
    units: 'Система мір',
    statsTitle: 'Статистика команд',
    periodDays: 'Період, днів',
    timeZone: 'Часовий пояс',
    statusTitle: 'Стан системи',
    devicesTitle: 'Апаратні помічники та телеметрія',
    serialNumber: 'Серійний №',
    firmware: 'Прошивка',
    battery: 'Заряд',
    signal: 'Сигнал',
    fsmState: 'Стан FSM',
    bufferSize: 'Буфер',
    lastSeen: 'Останній зв’язок',
    settingsTitle: 'Налаштування бізнес-логіки',
    backupsTitle: 'Резервні копії',
    createBackup: 'Створити копію',
    transferTitle: 'Експорт та імпорт каталогу й налаштувань',
    exportData: 'Експортувати JSON',
    importData: 'Імпортувати JSON:',
    certificatesTitle: 'Сертифікати',
    upload: 'Завантажити',
    usersTitle: 'Користувачі та персональні дані',
    auditTitle: 'Журнал аудиту',
    source: 'Спосіб розпізнавання',
    confidence: 'Впевненість',
    maskedText: 'Текст (з маскуванням)',
    action: 'Дія',
    parameters: 'Параметри',
    status: 'Стан',
    riskScore: 'Оцінка ризику',
    mode: 'Режим підтвердження',
    expires: 'Підтвердити до',
    factor: 'Фактор',
    value: 'Значення',
    phone: 'Підтвердити на телефоні',
    cancel: 'Скасувати',
    execute: 'Виконано',
    hintTap: 'Торкніться датчика TOUCH на пристрої',
    hintHold: 'Утримуйте датчик TOUCH на пристрої',
    hintPhone: 'Датчик утримано. Підтвердьте команду на телефоні',
    created: 'Створено',
    name: 'Назва',
    risk: 'Ризик',
    keywords: 'Ключові слова',
    total: 'Усього',
    executed: 'Виконано',
    errors: 'Помилки',
    errorRate: 'Частка помилок',
    median: 'Медіана, мс',
    p95: '95-й процентиль, мс',
    day: 'День',
    save: 'Зберегти',
    byDefault: 'за замовчуванням',
    download: 'Завантажити',
    restore: 'Відновити',
    confirmRestore: 'Відновити базу даних з копії {name}? Поточні дані буде замінено.',
    size: 'Розмір',
    validTo: 'Дійсний до',
    daysLeft: 'Днів',
    state: 'Стан',
    remove: 'Видалити',
    fullName: 'ПІБ',
    role: 'Роль',
    exportPersonal: 'Експорт даних',
    anonymize: 'Анонімізувати',
    confirmAnonymize: 'Анонімізувати користувача {name}? Дію не можна скасувати.',
    time: 'Час',
    operation: 'Операція',
    details: 'Подробиці',
    done: 'Готово',
    restoredRows: 'Відновлено рядків',
    recognition: 'Розпізнавання',
    fallbackReason: 'Причина резервного алгоритму',
    settingKey: 'Ключ',
    subject: 'Суб’єкт',
    entity: 'Об’єкт',
    kb: 'КБ',
    emailPlaceholder: 'ел. пошта',
    passwordPlaceholder: 'пароль',
    intentPlaceholder: 'зміни кількість SKU-778 на 12',
    keyPlaceholder: '-----BEGIN PRIVATE KEY----- (необов’язково)',
    factorNames: {
      base: 'Базовий ризик дії',
      deviation: 'Відхилення параметра (медіана, MAD)',
      uncertainty: 'Невпевненість розпізнавання',
      userErrors: 'Частка помилок користувача',
      offHours: 'Поза робочими годинами',
    },
  },
  en: {
    title: 'Allowed Actions — test client',
    language: 'Language',
    logout: 'Log out',
    login: 'Sign in',
    signIn: 'Sign in',
    demoAccounts: 'Demo accounts:',
    tabIntent: 'Request → command',
    tabCatalog: 'Catalog',
    tabStats: 'Statistics',
    tabAdmin: 'Administration',
    tabUsers: 'Users (GDPR)',
    tabAudit: 'Audit log',
    intentTitle: 'Voice request → typed command',
    deviceId: 'Device',
    openSession: 'Open session',
    session: 'Session',
    recognize: 'Recognize',
    recentCommands: 'Recent commands',
    refresh: 'Refresh',
    catalogTitle: 'Catalog of allowed actions',
    units: 'Measurement system',
    statsTitle: 'Command statistics',
    periodDays: 'Period, days',
    timeZone: 'Time zone',
    statusTitle: 'System status',
    devicesTitle: 'Hardware helpers and telemetry',
    serialNumber: 'Serial #',
    firmware: 'Firmware',
    battery: 'Battery',
    signal: 'Signal',
    fsmState: 'FSM state',
    bufferSize: 'Buffer',
    lastSeen: 'Last seen',
    settingsTitle: 'Business logic settings',
    backupsTitle: 'Backups',
    createBackup: 'Create backup',
    transferTitle: 'Catalog and settings export / import',
    exportData: 'Export JSON',
    importData: 'Import JSON:',
    certificatesTitle: 'Certificates',
    upload: 'Upload',
    usersTitle: 'Users and personal data',
    auditTitle: 'Audit log',
    source: 'Recognition source',
    confidence: 'Confidence',
    maskedText: 'Text (masked)',
    action: 'Action',
    parameters: 'Parameters',
    status: 'Status',
    riskScore: 'Risk score',
    mode: 'Confirmation mode',
    expires: 'Confirm before',
    factor: 'Factor',
    value: 'Value',
    phone: 'Confirm on phone',
    cancel: 'Cancel',
    execute: 'Executed',
    hintTap: 'Tap the TOUCH sensor on the device',
    hintHold: 'Hold the TOUCH sensor on the device',
    hintPhone: 'The sensor was held. Confirm the command on the phone',
    created: 'Created',
    name: 'Name',
    risk: 'Risk',
    keywords: 'Keywords',
    total: 'Total',
    executed: 'Executed',
    errors: 'Errors',
    errorRate: 'Error rate',
    median: 'Median, ms',
    p95: '95th percentile, ms',
    day: 'Day',
    save: 'Save',
    byDefault: 'default',
    download: 'Download',
    restore: 'Restore',
    confirmRestore: 'Restore the database from {name}? Current data will be replaced.',
    size: 'Size',
    validTo: 'Valid to',
    daysLeft: 'Days',
    state: 'State',
    remove: 'Delete',
    fullName: 'Full name',
    role: 'Role',
    exportPersonal: 'Export data',
    anonymize: 'Anonymize',
    confirmAnonymize: 'Anonymize user {name}? This cannot be undone.',
    time: 'Time',
    operation: 'Operation',
    details: 'Details',
    done: 'Done',
    restoredRows: 'Rows restored',
    recognition: 'Recognition',
    fallbackReason: 'Fallback reason',
    settingKey: 'Key',
    subject: 'Subject',
    entity: 'Entity',
    kb: 'KB',
    emailPlaceholder: 'email',
    passwordPlaceholder: 'password',
    intentPlaceholder: 'set the quantity of SKU-778 to 12',
    keyPlaceholder: '-----BEGIN PRIVATE KEY----- (optional)',
    factorNames: {
      base: 'Base risk of the action',
      deviation: 'Parameter deviation (median, MAD)',
      uncertainty: 'Recognition uncertainty',
      userErrors: 'User error rate',
      offHours: 'Outside working hours',
    },
  },
};

/** Вкладки, доступні кожній ролі */
const TABS_BY_ROLE = {
  OPERATOR: ['intent', 'catalog'],
  CATALOG_ADMIN: ['catalog', 'stats'],
  SYSTEM_ADMIN: ['intent', 'catalog', 'stats', 'admin', 'users', 'audit'],
};
const TAB_TITLES = {
  intent: 'tabIntent',
  catalog: 'tabCatalog',
  stats: 'tabStats',
  admin: 'tabAdmin',
  users: 'tabUsers',
  audit: 'tabAudit',
};
const LOCALE_TAGS = { uk: 'uk-UA', en: 'en-GB' };
/** Порядок факторів як у формулі оцінки ризику (jsonb не зберігає порядок ключів) */
const FACTOR_ORDER = ['base', 'deviation', 'uncertainty', 'userErrors', 'offHours'];
/** Період автоматичного оновлення журналу команд і телеметрії, мс */
const REFRESH_PERIOD_MS = 2000;

const state = {
  lang: 'uk',
  token: null,
  user: null,
  tab: null,
  sessionId: null,
  /** Останній результат розпізнавання; перемальовується при зміні мови */
  result: null,
};

const $ = (selector) => document.querySelector(selector);

/** Помилка відповіді API з перекладеним сервером повідомленням */
class ApiError extends Error {
  constructor(status, body) {
    const details = Array.isArray(body?.errors) ? `: ${body.errors.join('; ')}` : '';
    super(`${status} — ${body?.message ?? 'Error'}${details}`);
  }
}

function t(key, params = {}) {
  const text = TEXTS[state.lang][key] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name) => params[name] ?? match);
}

function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
}

/** Дата в часовому поясі користувача; у підказці — UTC */
function formatDate(value) {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  const local = new Intl.DateTimeFormat(LOCALE_TAGS[state.lang], {
    dateStyle: 'short',
    timeStyle: 'medium',
    timeZone: state.user?.timeZone ?? 'UTC',
  }).format(date);
  return `<span title="UTC: ${date.toISOString()}">${escapeHtml(local)}</span>`;
}

function formatNumber(value, digits = 3) {
  if (value === null || value === undefined) {
    return '—';
  }
  return new Intl.NumberFormat(LOCALE_TAGS[state.lang], {
    maximumFractionDigits: digits,
  }).format(value);
}

/** Формує HTML-таблицю; значення клітинок уже мають бути безпечними */
function table(headers, rows) {
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
  const body = rows
    .map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
    .join('');
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

async function api(method, path, body, headers = {}) {
  const requestHeaders = { 'Accept-Language': state.lang, ...headers };
  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  if (state.token) {
    requestHeaders.Authorization = `Bearer ${state.token}`;
  }
  const response = await fetch(`/api${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    throw new ApiError(response.status, data);
  }
  return data;
}

function showMessage(text, isError = false) {
  const element = $('#message');
  element.textContent = text;
  element.classList.toggle('error', isError);
  element.classList.remove('hidden');
}

/** Виконує дію та показує помилку API, якщо вона виникла */
async function run(action) {
  // Повідомлення попередньої дії вже неактуальне
  $('#message').classList.add('hidden');
  try {
    await action();
  } catch (error) {
    showMessage(error.message, true);
  }
}

function downloadJson(data, fileName) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Перекладає статичні написи та перемальовує вже показані дані */
function applyTexts() {
  document.documentElement.lang = state.lang;
  document.title = t('title');
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  renderTabs();
  renderSession();
  renderResult();
}

// --- Вхід і вкладки ---

async function login(email, password) {
  const result = await api('POST', '/auth/login', { email, password });
  state.token = result.accessToken;
  state.user = result.user;
  state.lang = result.user.locale;
  $('#language').value = state.lang;
  $('#units').value = result.user.measurementSystem;
  $('#stats-tz').value = result.user.timeZone;
  // Демонстраційний пристрій HB-0001 закріплено за оператором
  $('#device-id').value = result.user.role === 'OPERATOR' ? '1' : '';
  $('#login-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  $('#logout').classList.remove('hidden');
  $('#user-info').textContent = `${result.user.fullName} (${result.user.role})`;
  applyTexts();
  openTab(TABS_BY_ROLE[state.user.role][0]);
}

function renderTabs() {
  if (!state.user) {
    return;
  }
  $('#tabs').innerHTML = TABS_BY_ROLE[state.user.role]
    .map((tab) => {
      const active = tab === state.tab ? ' class="active"' : '';
      return `<button data-tab="${tab}"${active}>${escapeHtml(t(TAB_TITLES[tab]))}</button>`;
    })
    .join('');
}

function openTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tab').forEach((section) => section.classList.add('hidden'));
  $(`#tab-${tab}`).classList.remove('hidden');
  document.querySelectorAll('#tabs button').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === tab);
  });
  const loaders = {
    intent: loadCommands,
    catalog: loadCatalog,
    stats: loadStats,
    admin: loadAdministration,
    users: loadUsers,
    audit: loadAudit,
  };
  run(loaders[tab]);
}

// --- Запит → команда ---

async function openSession() {
  // Без номера пристрою сесія відкривається для тестового клієнта
  const deviceId = $('#device-id').value;
  const session = await api('POST', '/sessions', deviceId ? { deviceId: Number(deviceId) } : {});
  state.sessionId = session.id;
  renderSession();
}

function renderSession() {
  $('#session-info').textContent = state.sessionId ? `${t('session')} #${state.sessionId}` : '';
}

async function recognize(text) {
  if (!state.sessionId) {
    await openSession();
  }
  // Результат попереднього запиту не має залишатися поруч із новою помилкою
  state.result = null;
  renderResult();
  const result = await api('POST', '/intents', {
    sessionId: state.sessionId,
    text,
    idempotencyKey: `web-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
  });
  state.result = { recognition: result.recognition, command: result.command };
  renderResult();
  await loadCommands();
}

function renderResult() {
  if (!state.result) {
    $('#intent-result').innerHTML = '';
    return;
  }
  const { recognition, command } = state.result;
  $('#intent-result').innerHTML =
    (recognition ? renderRecognition(recognition) : '') + renderCommand(command);
}

function renderRecognition(recognition) {
  const rows = [
    [t('source'), `<span class="badge">${escapeHtml(recognition.source)}</span>`],
    [t('confidence'), formatNumber(recognition.confidence)],
    [t('maskedText'), escapeHtml(recognition.maskedText)],
  ];
  if (recognition.fallbackReason) {
    rows.push([t('fallbackReason'), escapeHtml(recognition.fallbackReason)]);
  }
  return table([t('recognition'), t('value')], rows);
}

function renderCommand(command) {
  const name = state.lang === 'en' ? command.action.nameEn : command.action.nameUk;
  const parameters = command.parameters
    .map((item) => `${escapeHtml(item.code)} = ${escapeHtml(item.value)} ${escapeHtml(item.unit ?? '')}`)
    .join('<br>');
  const values = command.risk.factors ?? {};
  const factors = FACTOR_ORDER.filter((key) => key in values).map((key) => [
    escapeHtml(TEXTS[state.lang].factorNames[key]),
    formatNumber(values[key]),
  ]);
  const buttons = availableActions(command)
    .map((kind) => `<button data-command="${command.id}" data-kind="${kind}">${escapeHtml(t(kind))}</button>`)
    .join(' ');
  return (
    table(
      [t('action'), t('parameters'), t('status'), t('riskScore'), t('mode'), t('expires')],
      [[
        `${escapeHtml(name)}<br><span class="muted">${escapeHtml(command.action.code)}</span>`,
        parameters,
        `<span class="badge">${escapeHtml(command.status)}</span>`,
        formatNumber(command.risk.score),
        escapeHtml(command.risk.confirmationMode ?? '—'),
        formatDate(command.confirmationExpiresAt),
      ]],
    ) +
    table([t('factor'), t('value')], factors) +
    `<div class="row" style="margin-top:8px">${buttons} <strong>${escapeHtml(commandHint(command))}</strong></div>`
  );
}

/** Кнопки, доречні для поточного стану команди */
function availableActions(command) {
  if (command.status === 'PENDING_CONFIRMATION') {
    return command.deviceConfirmedAt ? ['phone', 'cancel'] : ['cancel'];
  }
  return command.status === 'CONFIRMED' ? ['execute'] : [];
}

/** Підказка, яку дію користувач має виконати далі */
function commandHint(command) {
  if (command.status !== 'PENDING_CONFIRMATION') {
    return '';
  }
  if (command.risk.confirmationMode === 'TAP') {
    return t('hintTap');
  }
  return command.deviceConfirmedAt ? t('hintPhone') : t('hintHold');
}

async function handleCommandButton(commandId, kind) {
  const actions = {
    phone: () => api('POST', `/commands/${commandId}/confirm`),
    cancel: () => api('PATCH', `/commands/${commandId}/status`, { status: 'CANCELLED' }),
    execute: async () => {
      await api('PATCH', `/commands/${commandId}/status`, { status: 'DISPATCHED' });
      await api('PATCH', `/commands/${commandId}/status`, { status: 'EXECUTED', resultCode: 'OK' });
    },
  };
  await actions[kind]();
  const command = await api('GET', `/commands/${commandId}`);
  const recognition = state.result?.command.id === commandId ? state.result.recognition : null;
  state.result = { recognition, command };
  renderResult();
  showMessage(`${t('done')}: #${commandId} → ${command.status}`);
  await loadCommands();
}

/**
 * Оновлює відкриту команду, якщо її стан змінив апаратний помічник (дотик,
 * утримання, скасування) або минув час підтвердження
 */
async function refreshResult() {
  const current = state.result?.command;
  if (current?.status !== 'PENDING_CONFIRMATION') {
    return;
  }
  const command = await api('GET', `/commands/${current.id}`);
  const isChanged =
    command.status !== current.status || command.deviceConfirmedAt !== current.deviceConfirmedAt;
  if (isChanged && state.result?.command.id === command.id) {
    state.result = { ...state.result, command };
    renderResult();
  }
}

/** Періодично оновлює дані, які змінює пристрій, на відкритій вкладці */
async function refreshOpenTab() {
  if (!state.token || document.hidden) {
    return;
  }
  if (state.tab === 'intent') {
    await Promise.all([refreshResult(), loadCommands()]);
  } else if (state.tab === 'admin') {
    await loadDevices();
  }
}

async function loadCommands() {
  const page = await api('GET', '/commands?limit=10');
  $('#commands-list').innerHTML = table(
    ['#', t('created'), t('action'), t('status'), t('mode'), t('riskScore'), t('source')],
    page.items.map((command) => [
      String(command.id),
      formatDate(command.createdAt),
      escapeHtml(command.action.code),
      `<span class="badge">${escapeHtml(command.status)}</span>`,
      escapeHtml(command.risk.confirmationMode ?? '—'),
      formatNumber(command.risk.score),
      escapeHtml(command.recognitionSource),
    ]),
  );
}

// --- Каталог ---

async function loadCatalog() {
  const units = $('#units').value;
  const page = await api('GET', `/actions?limit=100&lang=${state.lang}&units=${units}`);
  $('#catalog-list').innerHTML = table(
    [t('action'), t('name'), t('risk'), t('parameters'), t('keywords')],
    page.items.map((action) => [
      escapeHtml(action.code),
      escapeHtml(state.lang === 'en' ? action.nameEn : action.nameUk),
      escapeHtml(action.riskLevel),
      action.parameters
        .map((parameter) => {
          const display = parameter.display ?? parameter;
          const range = `[${formatNumber(display.minValue)}; ${formatNumber(display.maxValue)}]`;
          return `${escapeHtml(parameter.code)}: ${escapeHtml(parameter.type)} ${escapeHtml(display.unit ?? '')} ${range}`;
        })
        .join('<br>'),
      escapeHtml(action.keywords.map((item) => item.keyword).join(', ')),
    ]),
  );
}

// --- Статистика ---

async function loadStats() {
  const days = Number($('#stats-days').value);
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const timeZone = encodeURIComponent($('#stats-tz').value);
  const stats = await api('GET', `/analytics/commands?from=${from}&timeZone=${timeZone}`);
  $('#stats-result').innerHTML =
    table(
      [t('action'), t('total'), t('executed'), t('errorRate'), t('median'), t('p95')],
      stats.byAction.map((item) => [
        escapeHtml(item.code),
        String(item.total),
        String(item.executed),
        formatNumber(item.errorRate),
        formatNumber(item.medianMs, 0),
        formatNumber(item.p95Ms, 0),
      ]),
    ) +
    table(
      [t('day'), t('total'), t('executed'), t('errors')],
      stats.byDay.map((item) => [escapeHtml(item.day), String(item.total), String(item.executed), String(item.errors)]),
    ) +
    table(
      [t('source'), t('total'), t('confidence')],
      stats.recognition.map((item) => [escapeHtml(item.source), String(item.total), formatNumber(item.averageConfidence)]),
    );
}

// --- Адміністрування ---

/** Завантажує всі розділи вкладки: потрібно після відновлення чи імпорту */
function loadAdministration() {
  return Promise.all([
    loadStatus(),
    loadDevices(),
    loadSettings(),
    loadBackups(),
    loadCertificates(),
  ]);
}

async function loadStatus() {
  const status = await api('GET', '/admin/status');
  $('#status-result').innerHTML = `<pre>${escapeHtml(JSON.stringify(status, null, 2))}</pre>`;
}

async function loadDevices() {
  const page = await api('GET', '/devices?limit=50');
  $('#devices-list').innerHTML = table(
    [
      t('serialNumber'),
      t('name'),
      t('status'),
      t('firmware'),
      t('battery'),
      t('signal'),
      t('fsmState'),
      t('bufferSize'),
      t('lastSeen'),
    ],
    page.items.map((device) => {
      const tel = device.telemetry;
      const battery = tel
        ? `${formatNumber(tel.batteryPct, 1)}% (${tel.batteryVoltageMv} mV)`
        : '—';
      const signal = tel
        ? `${formatNumber(tel.rssiDbm, 1)} dBm (${tel.rssiQuality}%)`
        : '—';
      return [
        escapeHtml(device.serialNumber),
        escapeHtml(device.name),
        `<span class="badge">${escapeHtml(device.status)}</span>`,
        escapeHtml(device.firmwareVersion ?? '—'),
        escapeHtml(battery),
        escapeHtml(signal),
        escapeHtml(tel?.fsmState ?? '—'),
        tel ? String(tel.bufferedEvents) : '—',
        formatDate(device.lastSeenAt),
      ];
    }),
  );
}

async function loadSettings() {
  const settings = await api('GET', '/settings');
  $('#settings-list').innerHTML = table(
    [t('settingKey'), t('value'), ''],
    settings.map((setting) => [
      `${escapeHtml(setting.key)}${setting.isDefault ? `<br><span class="muted">${escapeHtml(t('byDefault'))}</span>` : ''}`,
      `<textarea rows="2" cols="60" data-setting="${escapeHtml(setting.key)}">${escapeHtml(JSON.stringify(setting.value))}</textarea>`,
      `<button data-save-setting="${escapeHtml(setting.key)}">${escapeHtml(t('save'))}</button>`,
    ]),
  );
}

async function saveSetting(key) {
  const value = JSON.parse(document.querySelector(`[data-setting="${key}"]`).value);
  await api('PUT', `/settings/${key}`, { value });
  showMessage(`${t('done')}: ${key}`);
  await loadSettings();
}

async function loadBackups() {
  const backups = await api('GET', '/admin/backups');
  $('#backups-list').innerHTML = table(
    [t('name'), t('created'), t('size'), ''],
    backups.map((backup) => [
      escapeHtml(backup.name),
      formatDate(backup.createdAt),
      `${formatNumber(backup.sizeBytes / 1024, 1)} ${escapeHtml(t('kb'))}`,
      `<button data-download-backup="${escapeHtml(backup.name)}">${escapeHtml(t('download'))}</button>
       <button data-restore-backup="${escapeHtml(backup.name)}">${escapeHtml(t('restore'))}</button>`,
    ]),
  );
}

async function loadCertificates() {
  const certificates = await api('GET', '/admin/certificates');
  $('#certificates-list').innerHTML = table(
    [t('name'), t('subject'), t('validTo'), t('daysLeft'), t('state'), ''],
    certificates.map((item) => [
      escapeHtml(item.name),
      escapeHtml(item.subject),
      formatDate(item.validTo),
      String(item.daysLeft),
      `<span class="badge">${escapeHtml(item.state)}</span>`,
      `<button data-delete-certificate="${item.id}">${escapeHtml(t('remove'))}</button>`,
    ]),
  );
}

async function uploadCertificate() {
  await api('POST', '/admin/certificates', {
    name: $('#certificate-name').value,
    certificatePem: $('#certificate-pem').value,
    privateKeyPem: $('#certificate-key').value || undefined,
  });
  $('#certificate-form').reset();
  showMessage(t('done'));
  await loadCertificates();
}

async function importFile(file) {
  const data = JSON.parse(await file.text());
  const result = await api('POST', '/admin/import', data);
  $('#import-result').textContent = JSON.stringify(result, null, 2);
  await loadAdministration();
  showMessage(t('done'));
}

// --- Користувачі та журнал аудиту ---

async function loadUsers() {
  const page = await api('GET', '/users?limit=100');
  $('#users-list').innerHTML = table(
    ['#', 'Email', t('fullName'), t('role'), ''],
    page.items.map((user) => [
      String(user.id),
      escapeHtml(user.email),
      escapeHtml(user.fullName),
      escapeHtml(user.role.code),
      `<button data-export-user="${user.id}">${escapeHtml(t('exportPersonal'))}</button>
       <button data-anonymize-user="${user.id}" data-name="${escapeHtml(user.fullName)}">${escapeHtml(t('anonymize'))}</button>`,
    ]),
  );
}

async function loadAudit() {
  const page = await api('GET', '/audit-logs?limit=20');
  $('#audit-list').innerHTML = table(
    [t('time'), t('operation'), t('entity'), t('details')],
    page.items.map((entry) => [
      formatDate(entry.createdAt),
      escapeHtml(entry.operation),
      escapeHtml(`${entry.entityType} ${entry.entityId ?? ''}`),
      escapeHtml(entry.details ?? ''),
    ]),
  );
}

// --- Обробники подій ---

/** Обробник кліків за data-атрибутами кнопок, створених динамічно */
async function handleClick(target) {
  const data = target.dataset;
  if (data.tab) {
    openTab(data.tab);
  } else if (data.demo) {
    const [email, password] = data.demo.split(':');
    await login(email, password);
  } else if (data.command) {
    await handleCommandButton(Number(data.command), data.kind);
  } else if (data.saveSetting) {
    await saveSetting(data.saveSetting);
  } else if (data.downloadBackup) {
    const response = await fetch(`/api/admin/backups/${data.downloadBackup}`, {
      headers: { Authorization: `Bearer ${state.token}` },
    });
    downloadJson(await response.json(), data.downloadBackup);
  } else if (data.restoreBackup) {
    if (confirm(t('confirmRestore', { name: data.restoreBackup }))) {
      const result = await api('POST', `/admin/backups/${data.restoreBackup}/restore`);
      const rows = Object.entries(result.rows).map(([name, count]) => `${name} ${count}`);
      await loadAdministration();
      showMessage(`${t('restoredRows')}: ${rows.join(', ')}`);
    }
  } else if (data.deleteCertificate) {
    await api('DELETE', `/admin/certificates/${data.deleteCertificate}`);
    await loadCertificates();
  } else if (data.exportUser) {
    const personalData = await api('GET', `/users/${data.exportUser}/personal-data`);
    downloadJson(personalData, `personal-data-${data.exportUser}.json`);
  } else if (data.anonymizeUser) {
    if (confirm(t('confirmAnonymize', { name: data.name }))) {
      await api('POST', `/users/${data.anonymizeUser}/anonymize`);
      await loadUsers();
    }
  }
}

document.addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (target) {
    run(() => handleClick(target));
  }
});

$('#login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(() => login($('#email').value, $('#password').value));
});

$('#intent-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(() => recognize($('#intent-text').value));
});

$('#certificate-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(uploadCertificate);
});

$('#language').addEventListener('change', (event) => {
  state.lang = event.target.value;
  $('#message').classList.add('hidden');
  applyTexts();
  if (state.tab) {
    openTab(state.tab);
  }
});

// Помилка фонового оновлення не має перекривати повідомлення про дію користувача
setInterval(() => refreshOpenTab().catch(() => {}), REFRESH_PERIOD_MS);

$('#logout').addEventListener('click', () => window.location.reload());
$('#open-session').addEventListener('click', () => run(openSession));
$('#units').addEventListener('change', () => run(loadCatalog));
$('#load-stats').addEventListener('click', () => run(loadStats));
$('#load-status').addEventListener('click', () => run(loadStatus));
$('#create-backup').addEventListener('click', () =>
  run(async () => {
    await api('POST', '/admin/backups');
    await loadBackups();
  }),
);
$('#export-data').addEventListener('click', () =>
  run(async () => downloadJson(await api('GET', '/admin/export'), 'catalog-export.json')),
);
$('#import-file').addEventListener('change', (event) => {
  const [file] = event.target.files;
  if (file) {
    run(() => importFile(file));
  }
});
$('#load-audit').addEventListener('click', () => run(loadAudit));

if (['localhost', '127.0.0.1'].includes(window.location.hostname)) {
  $('#demo-accounts').classList.remove('hidden');
}
applyTexts();
