import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  Equals,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ActionParameterDto } from '../../actions/dto/action-parameter.dto';
import { RiskLevel, RoleCode } from '../../database/entities';

/** Ознака та версія формату файлу експорту каталогу й налаштувань */
export const EXPORT_FORMAT = 'allowed-actions-catalog';
export const EXPORT_VERSION = 1;

/** Дія каталогу у файлі імпорту (ролі задаються кодами, а не id) */
export class ImportActionDto {
  @ApiProperty({ example: 'stock.write_off' })
  @Matches(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/)
  @MaxLength(64)
  code: string;

  @ApiProperty({ example: 'Списати товар' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  nameUk: string;

  @ApiProperty({ example: 'Write off item' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  nameEn: string;

  @ApiProperty({ enum: RiskLevel, enumName: 'RiskLevel' })
  @IsEnum(RiskLevel)
  riskLevel: RiskLevel;

  @ApiProperty({ example: true })
  @IsBoolean()
  isEnabled: boolean;

  @ApiProperty({ example: ['OPERATOR'], enum: RoleCode, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(RoleCode, { each: true })
  roles: RoleCode[];

  @ApiProperty({ example: ['списати', 'write off'], type: [String] })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  keywords: string[];

  @ApiProperty({ type: [ActionParameterDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ActionParameterDto)
  parameters: ActionParameterDto[];
}

/**
 * Файл імпорту каталогу дій і налаштувань (той самий формат, що й у
 * GET /api/admin/export)
 */
export class ImportDataDto {
  @ApiProperty({ example: EXPORT_FORMAT })
  @Equals(EXPORT_FORMAT)
  format: string;

  @ApiProperty({ example: EXPORT_VERSION })
  @Equals(EXPORT_VERSION)
  version: number;

  @ApiPropertyOptional({ example: '2026-12-09T18:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  exportedAt?: string;

  @ApiProperty({ type: [ImportActionDto] })
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ImportActionDto)
  actions: ImportActionDto[];

  @ApiPropertyOptional({
    example: { 'confirmation.ttlSeconds': 60 },
    description: 'Налаштування: ключ → значення',
  })
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}
