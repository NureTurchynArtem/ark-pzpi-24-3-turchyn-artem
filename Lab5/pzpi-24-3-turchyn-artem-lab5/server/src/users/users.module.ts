import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import {
  AuditLog,
  Command,
  Device,
  Role,
  Session,
  User,
} from '../database/entities';
import { RolesController, UsersController } from './users.controller';
import { UsersService } from './users.service';

/**
 * Модуль керування користувачами, довідником ролей і правами суб'єктів
 * персональних даних
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([User, Role, Session, Command, Device, AuditLog]),
    AuditModule,
  ],
  controllers: [UsersController, RolesController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
