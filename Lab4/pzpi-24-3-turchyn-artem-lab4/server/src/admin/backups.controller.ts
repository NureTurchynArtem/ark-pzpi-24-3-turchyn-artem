import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createReadStream } from 'fs';
import { Auth, CurrentUser } from '../auth/auth.decorators';
import { AuthUser } from '../auth/auth.types';
import { RoleCode } from '../database/entities';
import { BackupInfo, BackupsService, RestoreResult } from './backups.service';

@ApiTags('Адміністрування: резервні копії')
@Controller('admin/backups')
export class BackupsController {
  constructor(private readonly backupsService: BackupsService) {}

  @Get()
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({ summary: 'Список резервних копій бази даних' })
  findAll(): Promise<BackupInfo[]> {
    return this.backupsService.findAll();
  }

  @Post()
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Створити резервну копію бази даних і налаштувань',
  })
  create(@CurrentUser() actor: AuthUser): Promise<BackupInfo> {
    return this.backupsService.create(actor);
  }

  @Get(':name')
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({ summary: 'Завантажити файл резервної копії' })
  async download(@Param('name') name: string): Promise<StreamableFile> {
    const path = await this.backupsService.getFilePath(name);
    return new StreamableFile(createReadStream(path), {
      type: 'application/json',
      disposition: `attachment; filename="${name}"`,
    });
  }

  @Post(':name/restore')
  @Auth(RoleCode.SYSTEM_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Відновити базу даних з резервної копії (перевіряються контрольна сума ' +
      'та версія схеми)',
  })
  restore(
    @Param('name') name: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<RestoreResult> {
    return this.backupsService.restore(name, actor);
  }
}
