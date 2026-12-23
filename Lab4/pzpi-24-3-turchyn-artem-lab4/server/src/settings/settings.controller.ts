import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth, CurrentUser } from '../auth/auth.decorators';
import { AuthUser } from '../auth/auth.types';
import { RoleCode } from '../database/entities';
import { UpdateSettingDto } from './dto/update-setting.dto';
import { SettingsService, SettingView } from './settings.service';

@ApiTags('Адміністрування: налаштування')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Системні налаштування бізнес-логіки зі значеннями за замовчуванням',
  })
  findAll(): Promise<SettingView[]> {
    return this.settingsService.findAll();
  }

  @Put(':key')
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Змінити налаштування (risk.weights, risk.thresholds, ' +
      'confirmation.ttlSeconds, confirmation.holdMs, workingHours, ' +
      'intent.minConfidence, llm)',
  })
  update(
    @Param('key') key: string,
    @Body() dto: UpdateSettingDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<SettingView> {
    return this.settingsService.update(key, dto.value, actor);
  }
}
