import { ApiProperty } from '@nestjs/swagger';
import { IsDefined } from 'class-validator';

/** Нове значення системного налаштування (структура залежить від ключа) */
export class UpdateSettingDto {
  @ApiProperty({
    example: { tap: 0.3, hold: 0.45 },
    description:
      'Число або об’єкт; правила перевірки описано для кожного ключа окремо',
  })
  @IsDefined()
  value: unknown;
}
