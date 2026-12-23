import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Locale } from '../../database/entities';
import { isLocalizedMessage, resolveLocale, translate } from '../i18n/i18n';

/**
 * Перекладає повідомлення HTTP-винятків мовою клієнта (українська або
 * англійська). Помилки валідації DTO отримують загальне перекладене
 * повідомлення та перелік порушених правил у полі errors.
 */
@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const status = exception.getStatus();
    const body = this.toBody(
      exception.getResponse(),
      status,
      resolveLocale(request),
    );
    response.status(status).json(body);
  }

  /** Формує тіло відповіді з перекладеним повідомленням */
  private toBody(
    body: string | object,
    status: number,
    locale: Locale,
  ): object {
    if (isLocalizedMessage(body)) {
      return {
        statusCode: status,
        message: translate(body.key, locale, body.params),
        messageKey: body.key,
      };
    }
    // ValidationPipe повертає масив порушених правил у полі message
    if (
      typeof body === 'object' &&
      'message' in body &&
      Array.isArray(body.message)
    ) {
      return {
        statusCode: status,
        message: translate('validation.failed', locale),
        messageKey: 'validation.failed',
        errors: body.message,
      };
    }
    return typeof body === 'string'
      ? { statusCode: status, message: body }
      : body;
  }
}
