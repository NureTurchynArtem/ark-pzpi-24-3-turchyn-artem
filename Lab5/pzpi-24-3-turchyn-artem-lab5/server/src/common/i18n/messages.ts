import { Locale } from '../../database/entities';

/**
 * Тексти повідомлень API українською та англійською мовами. У фігурних дужках
 * вказано параметри, які підставляються під час перекладу.
 */
export const MESSAGES = {
  'auth.invalidCredentials': {
    uk: 'Невірний email або пароль',
    en: 'Invalid email or password',
  },
  'auth.userDeactivated': {
    uk: 'Користувача деактивовано',
    en: 'User is deactivated',
  },
  'auth.missingToken': {
    uk: 'Відсутній токен доступу',
    en: 'Missing bearer token',
  },
  'auth.invalidToken': {
    uk: 'Недійсний або прострочений токен',
    en: 'Invalid or expired token',
  },
  'auth.insufficientRole': {
    uk: 'Недостатньо прав для цієї операції',
    en: 'Insufficient role for this operation',
  },
  'device.missingKey': {
    uk: 'Відсутній заголовок X-Device-Key',
    en: 'Missing X-Device-Key header',
  },
  'device.invalidKey': {
    uk: 'Невідомий або відкликаний ключ пристрою',
    en: 'Unknown or revoked device key',
  },
  'device.signatureRequired': {
    uk: 'Для запитів пристрою потрібен криптографічний підпис HMAC-SHA256',
    en: 'HMAC-SHA256 request signature is required for device requests',
  },
  'device.missingSignatureHeaders': {
    uk: 'Відсутні обов’язкові заголовки підпису (X-Device-Serial, X-Device-Timestamp, X-Device-Nonce, X-Device-Signature)',
    en: 'Missing required signature headers (X-Device-Serial, X-Device-Timestamp, X-Device-Nonce, X-Device-Signature)',
  },
  'device.timestampExpired': {
    uk: 'Часова мітка підписаного запиту пристрою виходить за допустиме вікно',
    en: 'Signed device request timestamp is outside the allowed window',
  },
  'device.replayDetected': {
    uk: 'Виявлено повторне відтворення запиту: лічильник nonce має зростати',
    en: 'Replay attack detected: request nonce must strictly increase',
  },
  'device.invalidSignature': {
    uk: 'Недійсний криптографічний підпис запиту пристрою',
    en: 'Invalid device request cryptographic signature',
  },
  'device.notFound': {
    uk: 'Пристрій {id} не знайдено',
    en: 'Device {id} not found',
  },
  'device.alreadyRevoked': {
    uk: 'Ключ пристрою {id} уже відкликано',
    en: 'Device {id} is already revoked',
  },
  'device.revoked': {
    uk: 'Ключ пристрою {id} відкликано',
    en: 'Device {id} is revoked',
  },
  'device.foreign': {
    uk: 'Пристрій {id} закріплено за іншим користувачем',
    en: 'Device {id} is assigned to another user',
  },
  'device.noOwner': {
    uk: 'Пристрій {id} не закріплено за користувачем',
    en: 'Device {id} has no owner',
  },
  'device.quickActionUnavailable': {
    uk: 'Дію {id} не можна запустити з меню пристрою',
    en: 'Action {id} cannot be started from the device menu',
  },
  'user.notFound': {
    uk: 'Користувача {id} не знайдено',
    en: 'User {id} not found',
  },
  'user.cannotDeleteSelf': {
    uk: 'Не можна видалити власний обліковий запис',
    en: 'You cannot delete your own account',
  },
  'user.cannotAnonymizeSelf': {
    uk: 'Не можна анонімізувати власний обліковий запис',
    en: 'You cannot anonymize your own account',
  },
  'user.alreadyAnonymized': {
    uk: 'Дані користувача {id} уже анонімізовано',
    en: 'User {id} is already anonymized',
  },
  'role.someNotFound': {
    uk: 'Деяких із зазначених ролей не існує',
    en: 'Some of the specified roles do not exist',
  },
  'action.notFound': {
    uk: 'Дію {id} не знайдено',
    en: 'Action {id} not found',
  },
  'action.notAvailable': {
    uk: 'Дія {id} недоступна',
    en: 'Action {id} is not available',
  },
  'action.roleNotAllowed': {
    uk: 'Роль {role} не має права виконувати дію {code}',
    en: 'Role {role} is not allowed to execute {code}',
  },
  'action.duplicateParameterCodes': {
    uk: 'Коди параметрів дії мають бути унікальними',
    en: 'Parameter codes must be unique within an action',
  },
  'action.invalidRange': {
    uk: 'Параметр {code}: мінімум більший за максимум',
    en: 'Parameter {code}: minValue is greater than maxValue',
  },
  'session.notFound': {
    uk: 'Сесію {id} не знайдено',
    en: 'Session {id} not found',
  },
  'session.foreign': {
    uk: 'Сесія належить іншому користувачу',
    en: 'Session belongs to another user',
  },
  'session.alreadyEnded': {
    uk: 'Сесію {id} уже завершено',
    en: 'Session {id} is already ended',
  },
  'command.notFound': {
    uk: 'Команду {id} не знайдено',
    en: 'Command {id} not found',
  },
  'command.foreign': {
    uk: 'Команда належить іншому користувачу',
    en: 'Command belongs to another user',
  },
  'command.transitionNotAllowed': {
    uk: 'Перехід {from} → {to} не дозволено',
    en: 'Transition {from} -> {to} is not allowed',
  },
  'command.systemTransition': {
    uk: 'Стан {status} встановлює лише сервер',
    en: 'Status {status} is set by the server only',
  },
  'command.notPending': {
    uk: 'Команда {id} не очікує підтвердження',
    en: 'Command {id} is not awaiting confirmation',
  },
  'command.confirmationExpired': {
    uk: 'Час підтвердження команди {id} минув',
    en: 'Confirmation time for command {id} has expired',
  },
  'command.phoneNotRequired': {
    uk: 'Команда {id} підтверджується лише на пристрої',
    en: 'Command {id} is confirmed on the device only',
  },
  'command.deviceConfirmationRequired': {
    uk: 'Спочатку утримайте датчик дотику на апаратному помічнику',
    en: 'Hold the touch sensor on the device first',
  },
  'parameter.unknown': {
    uk: 'Невідомі параметри: {codes}',
    en: 'Unknown parameters: {codes}',
  },
  'parameter.duplicate': {
    uk: 'Кожен параметр можна вказати лише один раз',
    en: 'Each parameter can be specified only once',
  },
  'parameter.missing': {
    uk: "Відсутні обов'язкові параметри: {codes}",
    en: 'Missing required parameters: {codes}',
  },
  'parameter.notBoolean': {
    uk: 'Параметр {code} має бути true або false',
    en: 'Parameter {code} must be true or false',
  },
  'parameter.wrongType': {
    uk: 'Параметр {code} має бути типу {type}',
    en: 'Parameter {code} must be {type}',
  },
  'parameter.outOfRange': {
    uk: 'Параметр {code} має бути в діапазоні [{min}; {max}]',
    en: 'Parameter {code} must be in range [{min}; {max}]',
  },
  'unit.incompatible': {
    uk: 'Параметр {code}: одиницю {from} не можна перетворити на {to}',
    en: 'Parameter {code}: unit {from} cannot be converted to {to}',
  },
  'intent.noActions': {
    uk: 'Для вашої ролі немає доступних дій',
    en: 'No actions are available for your role',
  },
  'intent.notRecognized': {
    uk: 'Запит не відповідає жодній дозволеній дії',
    en: 'The request does not match any allowed action',
  },
  'intent.llmDisabled': {
    uk: 'Мовну модель вимкнено в налаштуваннях або не задано ключ API',
    en: 'The language model is disabled in settings or the API key is not set',
  },
  'intent.llmFailed': {
    uk: 'Мовна модель недоступна ({error})',
    en: 'The language model is unavailable ({error})',
  },
  'setting.unknown': {
    uk: 'Невідоме налаштування {key}',
    en: 'Unknown setting {key}',
  },
  'setting.numberRange': {
    uk: 'Значення {key} має бути числом від {min} до {max}',
    en: 'Value of {key} must be a number from {min} to {max}',
  },
  'setting.invalidStructure': {
    uk: 'Значення {key} має містити поля: {fields}',
    en: 'Value of {key} must contain fields: {fields}',
  },
  'setting.weightsSum': {
    uk: 'Сума ваг факторів ризику має дорівнювати 1',
    en: 'Risk factor weights must sum to 1',
  },
  'setting.thresholdsOrder': {
    uk: 'Пороги мають задовольняти умову 0 < tap < hold < 1',
    en: 'Thresholds must satisfy 0 < tap < hold < 1',
  },
  'setting.workingHours': {
    uk: 'Робочі години задаються у форматі ГГ:ХХ, початок раніше за кінець',
    en: 'Working hours use the HH:MM format, start before end',
  },
  'backup.notFound': {
    uk: 'Резервну копію {name} не знайдено',
    en: 'Backup {name} not found',
  },
  'backup.corrupted': {
    uk: 'Файл резервної копії пошкоджено',
    en: 'The backup file is corrupted',
  },
  'backup.schemaMismatch': {
    uk: 'Резервну копію створено для іншої версії схеми бази даних',
    en: 'The backup was made for another database schema version',
  },
  'certificate.invalid': {
    uk: 'Некоректний сертифікат X.509 у форматі PEM',
    en: 'Invalid X.509 certificate in PEM format',
  },
  'certificate.invalidKey': {
    uk: 'Некоректний закритий ключ у форматі PEM',
    en: 'Invalid private key in PEM format',
  },
  'certificate.keyMismatch': {
    uk: 'Закритий ключ не відповідає сертифікату',
    en: 'The private key does not match the certificate',
  },
  'certificate.notFound': {
    uk: 'Сертифікат {id} не знайдено',
    en: 'Certificate {id} not found',
  },
  'validation.failed': {
    uk: 'Некоректні вхідні дані',
    en: 'Invalid input data',
  },
  'db.duplicate': {
    uk: 'Таке значення вже існує',
    en: 'Duplicate value',
  },
  'db.inUse': {
    uk: 'На запис посилаються інші записи',
    en: 'Record is still in use',
  },
  'db.relatedNotFound': {
    uk: "Пов'язаний запис не знайдено",
    en: 'Related record not found',
  },
  'db.checkViolated': {
    uk: 'Порушено обмеження {constraint}',
    en: 'Check constraint violated: {constraint}',
  },
  'db.invalidFormat': {
    uk: 'Некоректний формат значення',
    en: 'Invalid value format',
  },
  'db.error': {
    uk: 'Помилка бази даних',
    en: 'Database error',
  },
} as const satisfies Record<string, Record<Locale, string>>;

/** Ключ повідомлення API */
export type MessageKey = keyof typeof MESSAGES;
