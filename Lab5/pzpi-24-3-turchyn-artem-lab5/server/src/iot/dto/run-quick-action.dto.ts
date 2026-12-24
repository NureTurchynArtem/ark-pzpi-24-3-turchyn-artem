import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, IsPositive, IsString, Length } from 'class-validator';

/** Швидка дія, вибрана поворотним енкодером апаратного помічника */
export class RunQuickActionDto {
  @ApiProperty({
    example: 3,
    description: 'Дія з меню швидких дій (наприклад, timer.start)',
  })
  @IsInt()
  @IsPositive()
  actionId: number;

  @ApiProperty({
    example: 30,
    description: 'Значення параметра дії, налаштоване енкодером',
  })
  @IsNumber()
  value: number;

  @ApiProperty({
    example: 'HB-0001-qa-000001',
    description:
      'Ключ ідемпотентності: повторне надсилання не створює дубліката',
  })
  @IsString()
  @Length(8, 64)
  idempotencyKey: string;
}
