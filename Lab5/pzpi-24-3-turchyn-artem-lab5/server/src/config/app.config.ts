import 'dotenv/config';

const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT ?? 3000);

/**
 * Читає секрет зі змінної середовища. Значення для розробки відоме з
 * репозиторію, тому розгорнутий сервер без власного секрету не запускається.
 */
function readSecret(name: string, developmentValue: string): string {
  const value = process.env[name];
  if (value) {
    return value;
  }
  if (isProduction) {
    throw new Error(`Не задано змінну середовища ${name}`);
  }
  return developmentValue;
}

/**
 * Налаштування застосунку, які зчитуються зі змінних середовища (файл .env).
 * Значення за замовчуванням відповідають локальному запуску через docker-
 * compose. Налаштування бізнес-логіки, які змінює адміністратор, зберігаються
 * в базі даних (модуль settings).
 */
export const appConfig = {
  port,
  /** Адреса сервера для клієнтів; платформа Render задає її самостійно */
  publicUrl:
    process.env.PUBLIC_URL ??
    process.env.RENDER_EXTERNAL_URL ??
    `http://localhost:${port}`,
  jwt: {
    secret: readSecret('JWT_SECRET', 'dev-secret'),
    expiresInSeconds: Number(process.env.JWT_EXPIRES_IN ?? 3600),
  },
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5433),
    username: process.env.DB_USER ?? 'helper',
    password: process.env.DB_PASSWORD ?? 'helper',
    name: process.env.DB_NAME ?? 'allowed_actions',
    /** Шифрування з'єднання з перевіркою сертифіката хмарної СУБД */
    ssl: process.env.DB_SSL === 'true',
  },
  /** Підключення до великої мовної моделі через OpenAI-сумісне API */
  llm: {
    baseUrl: process.env.LLM_BASE_URL ?? 'https://api.groq.com/openai/v1',
    apiKey: process.env.LLM_API_KEY ?? '',
    model: process.env.LLM_MODEL ?? 'openai/gpt-oss-20b',
  },
  backups: {
    directory: process.env.BACKUP_DIR ?? 'backups',
  },
  /** Секрет, з якого виводиться ключ шифрування закритих ключів сертифікатів */
  encryptionSecret: readSecret('ENCRYPTION_KEY', 'dev-encryption-key'),
} as const;
