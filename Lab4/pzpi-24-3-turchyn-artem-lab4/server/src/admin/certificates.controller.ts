import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth, CurrentUser } from '../auth/auth.decorators';
import { AuthUser } from '../auth/auth.types';
import { RoleCode } from '../database/entities';
import { CertificatesService, CertificateView } from './certificates.service';
import { UploadCertificateDto } from './dto/upload-certificate.dto';

@ApiTags('Адміністрування: сертифікати')
@Controller('admin/certificates')
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @Get()
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Сертифікати зі строком дії та станом (VALID, EXPIRING_SOON …)',
  })
  findAll(): Promise<CertificateView[]> {
    return this.certificatesService.findAll();
  }

  @Post()
  @Auth(RoleCode.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Завантажити сертифікат X.509 і закритий ключ у форматі PEM',
  })
  upload(
    @Body() dto: UploadCertificateDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<CertificateView> {
    return this.certificatesService.upload(dto, actor);
  }

  @Delete(':id')
  @Auth(RoleCode.SYSTEM_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Видалити сертифікат' })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthUser,
  ): Promise<void> {
    return this.certificatesService.remove(id, actor);
  }
}
