import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../auth/auth.decorators';
import { RoleCode } from '../database/entities';
import { SystemStatus, SystemStatusService } from './system-status.service';

@ApiTags('Адміністрування: моніторинг')
@Controller('admin/status')
export class SystemStatusController {
  constructor(private readonly systemStatusService: SystemStatusService) {}

  @Get()
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Стан системи: БД, активні сесії, команди та пристрої, резервні копії, ' +
      'сертифікати, мовна модель',
  })
  getStatus(): Promise<SystemStatus> {
    return this.systemStatusService.getStatus();
  }
}
