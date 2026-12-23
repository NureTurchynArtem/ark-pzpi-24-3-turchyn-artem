import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Contains,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/** Сертифікат X.509 і (за потреби) закритий ключ у форматі PEM */
export class UploadCertificateDto {
  @ApiProperty({ example: 'api-localhost' })
  @Matches(/^[\w.-]{1,64}$/)
  name: string;

  @ApiProperty({
    example: '-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----',
  })
  @IsString()
  @Contains('BEGIN CERTIFICATE')
  @MaxLength(20000)
  certificatePem: string;

  @ApiPropertyOptional({
    example: '-----BEGIN PRIVATE KEY-----\n…\n-----END PRIVATE KEY-----',
    description: 'Зберігається лише в зашифрованому вигляді',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  privateKeyPem?: string;
}
