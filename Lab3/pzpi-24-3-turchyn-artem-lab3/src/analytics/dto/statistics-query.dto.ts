import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsOptional, IsTimeZone } from 'class-validator';

/** Період і часовий пояс, за якими формується статистика команд */
export class StatisticsQueryDto {
  @ApiPropertyOptional({
    example: '2026-11-01T00:00:00.000Z',
    description: 'Початок періоду (за замовчуванням — 30 днів тому)',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59.000Z',
    description: 'Кінець періоду (за замовчуванням — зараз)',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @ApiPropertyOptional({
    example: 'Europe/Kyiv',
    description:
      'Часовий пояс, за яким команди групуються по днях (за замовчуванням — ' +
      'пояс поточного користувача)',
  })
  @IsOptional()
  @IsTimeZone()
  timeZone?: string;
}
