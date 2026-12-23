import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentDevice } from '../auth/auth.decorators';
import { DeviceKeyGuard } from '../auth/guards/device-key.guard';
import { Device } from '../database/entities';
import { DeviceTelemetryDto } from './dto/device-telemetry.dto';
import { RunQuickActionDto } from './dto/run-quick-action.dto';
import {
  DeviceStateResponse,
  IotService,
  QuickActionResult,
  TelemetryAck,
} from './iot.service';

/**
 * Маршрути синхронізації та телеметрії IoT-клієнта (автентифікація підписом
 * HMAC-SHA256 або ключем пристрою)
 */
@ApiTags('Синхронізація та телеметрія (IoT-клієнт)')
@ApiSecurity('device-key')
@ApiSecurity('device-signature')
@ApiUnauthorizedResponse({
  description: 'Відсутній, недійсний або відкликаний ключ чи підпис пристрою',
})
@UseGuards(DeviceKeyGuard)
@Controller('device')
export class IotController {
  constructor(private readonly iotService: IotService) {}

  @Get('state')
  @ApiOperation({
    summary:
      'Отримати поточну команду на підтвердження, швидкі дії та налаштування',
  })
  getState(@CurrentDevice() device: Device): Promise<DeviceStateResponse> {
    return this.iotService.getState(device);
  }

  @Post('quick-actions')
  @ApiOperation({
    summary: 'Створити команду зі швидкої дії, вибраної енкодером',
  })
  runQuickAction(
    @CurrentDevice() device: Device,
    @Body() dto: RunQuickActionDto,
  ): Promise<QuickActionResult> {
    return this.iotService.runQuickAction(device, dto);
  }

  @Post('telemetry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Надіслати телеметрію апаратного помічника (заряд, RSSI, буфер)',
  })
  recordTelemetry(
    @CurrentDevice() device: Device,
    @Body() dto: DeviceTelemetryDto,
  ): Promise<TelemetryAck> {
    return this.iotService.recordTelemetry(device, dto);
  }
}
