import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { join } from 'path';
import { AppModule } from './app.module';
import { DatabaseExceptionFilter } from './common/filters/database-exception.filter';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { appConfig } from './config/app.config';

/**
 * Точка входу: створює застосунок, налаштовує валідацію, локалізовані
 * повідомлення про помилки, документацію API і сторінку адміністрування
 */
async function bootstrap(): Promise<void> {
  // rawBody потрібен для перевірки криптографічного підпису HMAC-SHA256
  // запитів від IoT-клієнта за точними байтами тіла
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  app.setGlobalPrefix('api');
  app.enableCors();
  // Валідація тіла та параметрів запиту за DTO; зайві поля відхиляються
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(
    new HttpExceptionFilter(),
    new DatabaseExceptionFilter(),
  );
  // Тестовий клієнт адміністрування — статична сторінка, яка працює через API
  app.useStaticAssets(join(__dirname, '..', 'public', 'admin'), {
    prefix: '/admin',
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Allowed Actions API')
    .setDescription(
      'REST API серверної частини програмної системи керування ' +
        'дозволеними діями мобільного застосунку через апаратний помічник. ' +
        'Мова повідомлень: заголовок Accept-Language (uk, en).',
    )
    .setVersion('1.2')
    .addBearerAuth()
    .addApiKey(
      { type: 'apiKey', name: 'X-Device-Key', in: 'header' },
      'device-key',
    )
    .addApiKey(
      { type: 'apiKey', name: 'X-Device-Signature', in: 'header' },
      'device-signature',
    )
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  // За сигналом SIGTERM від платформи сервер завершує запити й з'єднання з БД
  app.enableShutdownHooks();
  await app.listen(appConfig.port);
  const logger = new Logger('Bootstrap');
  logger.log(`API: ${appConfig.publicUrl}/api`);
  logger.log(`Swagger UI: ${appConfig.publicUrl}/api/docs`);
  logger.log(`Admin page: ${appConfig.publicUrl}/admin/`);
}

void bootstrap();
