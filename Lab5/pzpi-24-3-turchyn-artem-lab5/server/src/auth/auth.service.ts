import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { message } from '../common/i18n/i18n';
import { appConfig } from '../config/app.config';
import { User } from '../database/entities';
import { JwtPayload } from './auth.types';
import { LoginDto } from './dto/login.dto';

/** Відповідь на успішний вхід */
export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: {
    id: number;
    email: string;
    fullName: string;
    role: string;
    locale: string;
    timeZone: string;
    measurementSystem: string;
  };
}

/** Автентифікація користувачів за email і паролем із видачею JWT-токенів */
@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  /** Перевіряє облікові дані та видає JWT-токен доступу */
  async login(dto: LoginDto): Promise<LoginResponse> {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .innerJoinAndSelect('user.role', 'role')
      .where('user.email = :email', { email: dto.email.toLowerCase() })
      .getOne();
    const passwordMatches = user
      ? await bcrypt.compare(dto.password, user.passwordHash)
      : false;
    if (!user || !passwordMatches) {
      throw new UnauthorizedException(message('auth.invalidCredentials'));
    }
    if (!user.isActive) {
      throw new ForbiddenException(message('auth.userDeactivated'));
    }
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role.code,
    };
    return {
      accessToken: await this.jwtService.signAsync(payload),
      tokenType: 'Bearer',
      expiresIn: appConfig.jwt.expiresInSeconds,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.code,
        locale: user.locale,
        timeZone: user.timeZone,
        measurementSystem: user.measurementSystem,
      },
    };
  }

  /** Повертає профіль поточного користувача */
  async getProfile(userId: number): Promise<User> {
    const user = await this.users.findOne({
      where: { id: userId },
      relations: { role: true },
    });
    if (!user) {
      throw new NotFoundException(message('user.notFound', { id: userId }));
    }
    return user;
  }
}
