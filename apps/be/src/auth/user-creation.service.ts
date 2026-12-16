import { ConflictException, Injectable } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { User, UserStatus } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { AuthCryptoService } from './auth-crypto.service';
import type { RegisterDto } from './dto/auth.dto';

@Injectable()
export class UserCreationService {
  constructor(
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
  ) {}

  async create(body: RegisterDto, status: UserStatus) {
    if (await this.users.existsIncludingDeleted(body.loginId))
      throw new ConflictException('이미 존재하는 회원입니다.');
    const password = await this.crypto.hash(body.password);
    try {
      return await this.users.transaction(async (manager) => {
        const user = manager.create(User, {
          ...body,
          password,
          status,
          lastLoginAt: null,
          passwordChangedAt: new Date(),
        });
        return this.users.save(manager, user);
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      )
        throw new ConflictException('이미 존재하는 회원입니다.');
      throw error;
    }
  }
}
