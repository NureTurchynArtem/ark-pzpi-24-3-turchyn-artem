import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { message } from '../common/i18n/i18n';
import { ActionKeyword } from '../database/entities';
import { ActionParameterDto } from './dto/action-parameter.dto';

/**
 * Перевіряє унікальність кодів параметрів дії та коректність діапазонів
 * [min; max]; використовується під час створення дії та імпорту каталогу
 */
export function assertParametersValid(parameters: ActionParameterDto[]): void {
  const codes = parameters.map((parameter) => parameter.code);
  if (new Set(codes).size !== codes.length) {
    throw new BadRequestException(message('action.duplicateParameterCodes'));
  }
  const invalidRange = parameters.find(
    (parameter) =>
      parameter.minValue !== undefined &&
      parameter.minValue !== null &&
      parameter.maxValue !== undefined &&
      parameter.maxValue !== null &&
      parameter.minValue > parameter.maxValue,
  );
  if (invalidRange) {
    throw new BadRequestException(
      message('action.invalidRange', { code: invalidRange.code }),
    );
  }
}

/**
 * Нормалізує ключові слова дії: нижній регістр, без зайвих пробілів і
 * повторів
 */
export function normalizeKeywords(keywords: string[] = []): string[] {
  const normalized = keywords
    .map((keyword) => keyword.trim().toLowerCase())
    .filter((keyword) => keyword.length > 0);
  return [...new Set(normalized)];
}

/** Замінює ключові слова дії новим набором у межах транзакції */
export async function replaceKeywords(
  manager: EntityManager,
  actionId: number,
  keywords?: string[],
): Promise<void> {
  await manager.delete(ActionKeyword, { actionId });
  const normalized = normalizeKeywords(keywords);
  if (normalized.length > 0) {
    await manager.insert(
      ActionKeyword,
      normalized.map((keyword) => ({ actionId, keyword })),
    );
  }
}
