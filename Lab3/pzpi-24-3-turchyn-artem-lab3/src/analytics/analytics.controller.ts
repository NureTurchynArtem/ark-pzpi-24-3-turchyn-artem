import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth, CurrentUser } from '../auth/auth.decorators';
import { AuthUser } from '../auth/auth.types';
import { RoleCode } from '../database/entities';
import { AnalyticsService, CommandStatistics } from './analytics.service';
import { StatisticsQueryDto } from './dto/statistics-query.dto';

@ApiTags('Аналітика')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('commands')
  @Auth(RoleCode.CATALOG_ADMIN, RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Статистика команд: помилки за діями та днями, медіана і 95-й ' +
      'процентиль часу виконання, якість розпізнавання',
  })
  getCommandStatistics(
    @Query() query: StatisticsQueryDto,
    @CurrentUser() user: AuthUser,
  ): Promise<CommandStatistics> {
    return this.analyticsService.getCommandStatistics(query, user);
  }
}
