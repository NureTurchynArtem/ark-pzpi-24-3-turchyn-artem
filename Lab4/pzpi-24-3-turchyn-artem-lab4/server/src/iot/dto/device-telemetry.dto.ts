import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

/** Знімок телеметрії, який надсилає апаратний помічник (ESP32) */
export class DeviceTelemetryDto {
  @ApiProperty({ example: 84.5, description: 'Оцінка заряду батареї, %' })
  @IsNumber()
  @Min(0)
  @Max(100)
  batteryPct: number;

  @ApiProperty({ example: 4015, description: 'Напруга батареї, мВ' })
  @IsInt()
  @Min(2500)
  @Max(4500)
  batteryVoltageMv: number;

  @ApiProperty({
    example: -58.4,
    description: 'Згладжений рівень сигналу Wi-Fi, дБм',
  })
  @IsNumber()
  @Min(-120)
  @Max(0)
  rssiDbm: number;

  @ApiProperty({ example: 83, description: 'Якість сигналу Wi-Fi, 0–100 %' })
  @IsInt()
  @Min(0)
  @Max(100)
  rssiQuality: number;

  @ApiProperty({ example: '1.1.0', description: 'Версія прошивки пристрою' })
  @IsString()
  @Length(1, 16)
  firmwareVersion: string;

  @ApiProperty({ example: 142, description: 'Час безперервної роботи, с' })
  @IsInt()
  @Min(0)
  uptimeSec: number;

  @ApiProperty({
    example: 198400,
    description: 'Вільна оперативна пам’ять, байтів',
  })
  @IsInt()
  @Min(0)
  freeHeapBytes: number;

  @ApiProperty({
    example: 0,
    description: 'Кількість подій у локальному буфері NVS',
  })
  @IsInt()
  @Min(0)
  bufferedEvents: number;

  @ApiProperty({
    example: 'IDLE',
    description: 'Поточний стан скінченного автомата',
  })
  @IsString()
  @Length(1, 32)
  fsmState: string;

  @ApiPropertyOptional({
    example: 312.5,
    description: 'Поточна адаптивна базова лінія датчика дотику',
  })
  @IsOptional()
  @IsNumber()
  touchBaseline?: number;

  @ApiPropertyOptional({
    example: 185.2,
    description: 'Згладжений час відгуку сервера SRTT (RFC 6298), мс',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  srttMs?: number;
}
