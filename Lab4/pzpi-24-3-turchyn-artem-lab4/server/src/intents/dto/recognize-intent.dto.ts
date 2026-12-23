import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsPositive, IsString, Length } from 'class-validator';

/** Текст запиту користувача, який потрібно перетворити на команду */
export class RecognizeIntentDto {
  @ApiProperty({
    example: 2,
    description: 'Відкрита сесія поточного користувача',
  })
  @IsInt()
  @IsPositive()
  sessionId: number;

  @ApiProperty({
    example: 'зміни кількість SKU-778 на дванадцять',
    description: 'Текст голосового запиту (аудіо на сервер не передається)',
  })
  @IsString()
  @Length(1, 500)
  text: string;

  @ApiProperty({
    example: 'intent-0001',
    description: 'Ключ ідемпотентності команди, яка буде створена',
  })
  @IsString()
  @Length(8, 64)
  idempotencyKey: string;
}
