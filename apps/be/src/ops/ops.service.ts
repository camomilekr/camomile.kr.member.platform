import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { RegisterDto } from '../auth/dto/auth.dto';
import { UserCreationService } from '../auth/user-creation.service';
import { DomainException } from '../common/api-response.filter';
import { SessionService } from '../session/session.service';
import { UserRole, UserStatus } from '../user/user.entity';
import { presentUserProfile } from '../user/user.presenter';
import { UserRepository } from '../user/user.repository';

@Injectable()
export class OpsService {
  private readonly logger = new Logger(OpsService.name);
  constructor(
    private readonly creation: UserCreationService,
    private readonly users: UserRepository,
    private readonly sessions: SessionService,
  ) {}

  async create(input: Omit<RegisterDto, 'role'>) {
    const user = await this.creation.create(
      { ...input, role: UserRole.ADMIN },
      UserStatus.ACTIVE,
    );
    this.logger.log({
      action: 'create-admin',
      userId: user.userId,
      result: 'success',
    });
    return presentUserProfile(user);
  }

  async promote(userId: number) {
    const result = await this.users.transaction(async (manager) => {
      const user = await this.users.findByIdForUpdate(manager, userId);
      if (!user) throw new NotFoundException('사용자가 존재하지 않습니다.');
      if (user.role === UserRole.ADMIN)
        return { profile: presentUserProfile(user) };
      if (user.status !== UserStatus.ACTIVE)
        throw new DomainException(
          'INVALID_ADMIN_TARGET',
          '활성 회원만 관리자로 승급할 수 있습니다.',
          409,
        );
      const previous = await this.sessions.current(userId);
      // 기존 세션을 사용할 수 없게 될 때까지 회원 행의 잠금을 유지합니다.
      // Redis에서 세션을 지우지 못하면 관리자 변경도 취소해 다시 시도할 수 있게 합니다.
      await this.sessions.revoke(previous);
      user.role = UserRole.ADMIN;
      return {
        profile: presentUserProfile(await this.users.save(manager, user)),
        changed: true,
      };
    });
    if (result.changed) {
      this.logger.log({ action: 'promote-admin', userId, result: 'success' });
    }
    return result.profile;
  }
}
