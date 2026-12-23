import 'dotenv/config';

/**
 * Налаштування застосунку, які зчитуються зі змінних середовища (файл .env).
 * Значення за замовчуванням відповідають локальному запуску через docker-
 * compose. Налаштування бізнес-логіки, які змінює адміністратор, зберігаються
 * в базі даних (модуль settings).
 */
export const appConfig = {
  port: Number(process.env.PORT ?? 3000),
  jwt: {
    secret: process.env.JWT_SECRET ?? 'dev-secret',
    expiresInSeconds: Number(process.env.JWT_EXPIRES_IN ?? 3600),
  },
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5433),
    username: process.env.DB_USER ?? 'helper',
    password: process.env.DB_PASSWORD ?? 'helper',
    name: process.env.DB_NAME ?? 'allowed_actions',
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
  encryptionSecret: process.env.ENCRYPTION_KEY ?? 'dev-encryption-key',
} as const;
