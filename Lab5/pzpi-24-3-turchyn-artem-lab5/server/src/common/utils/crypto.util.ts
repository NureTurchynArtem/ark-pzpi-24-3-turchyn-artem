import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import { appConfig } from '../../config/app.config';

/** Алгоритм шифрування секретів у базі даних і довжина вектора ініціалізації */
const CIPHER_ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

/** Обчислює SHA-256 хеш рядка у шістнадцятковому вигляді */
export function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Обчислює код автентифікації повідомлення HMAC-SHA256 у hex-вигляді */
export function hmacSha256(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/**
 * Порівнює два шістнадцяткові рядки за сталий час, запобігаючи атакам за
 * часом виконання
 */
export function safeCompareHex(actual: string, expected: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(actual) || !/^[0-9a-f]{64}$/i.test(expected)) {
    return false;
  }
  const actualBuf = Buffer.from(actual.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expected.toLowerCase(), 'hex');
  return timingSafeEqual(actualBuf, expectedBuf);
}

/** Генерує новий секретний ключ апаратного помічника */
export function generateDeviceKey(): string {
  return `dk_${randomBytes(24).toString('hex')}`;
}

/**
 * Шифрує текст алгоритмом AES-256-GCM. Результат має вигляд
 * «iv.тег.шифротекст» у base64; тег автентифікації виявляє зміну даних.
 */
export function encryptText(plainText: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(CIPHER_ALGORITHM, encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, 'utf8'),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString('base64'))
    .join('.');
}

/** Розшифровує текст, зашифрований функцією encryptText */
export function decryptText(payload: string): string {
  const [iv, tag, encrypted] = payload
    .split('.')
    .map((part) => Buffer.from(part, 'base64'));
  const decipher = createDecipheriv(CIPHER_ALGORITHM, encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    'utf8',
  );
}

/** 256-бітний ключ шифрування, виведений із секрету в змінних середовища */
function encryptionKey(): Buffer {
  return createHash('sha256').update(appConfig.encryptionSecret).digest();
}
