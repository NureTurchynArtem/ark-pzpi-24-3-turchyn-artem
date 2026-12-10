import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth, CurrentUser } from '../auth/auth.decorators';
import { AuthUser } from '../auth/auth.types';
import { RoleCode } from '../database/entities';
import { ImportDataDto } from './dto/import-data.dto';
import { DataExport, ImportResult, TransferService } from './transfer.service';

@ApiTags('Адміністрування: експорт та імпорт')
@Controller('admin')
export class TransferController {
  constructor(private readonly transferService: TransferService) {}

  @Get('export')
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Експортувати каталог дій і системні налаштування в JSON',
  })
  exportData(): Promise<DataExport> {
    return this.transferService.exportData();
  }

  @Post('import')
  @Auth(RoleCode.SYSTEM_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Імпортувати каталог дій і налаштування з JSON (одна транзакція)',
  })
  importData(
    @Body() dto: ImportDataDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ImportResult> {
    return this.transferService.importData(dto, actor);
  }
}
