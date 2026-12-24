import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthCryptoService } from '../auth/auth-crypto.service';
import { normalizeLoginId } from '../common/normalize-login-id';
import { User, UserRole, UserStatus } from '../user/user.entity';

const DAY = 86_400_000;
export const seedLogin = (index: number) =>
  normalizeLoginId(
    `seed-user-${String(index + 1).padStart(5, '0')}@member.invalid`,
  );
export const seoulDay = (date: Date) =>
  new Date(date.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

export function parseSeedArgs(args: string[]) {
  const [command, ...options] = args;
  if (!['seed', 'clear', 'reset'].includes(command))
    throw new Error('명령어는 seed, clear, reset 중 하나여야 합니다.');
  if (options.length > 1 || (options.length && command === 'clear'))
    throw new Error('count 옵션을 확인해주세요.');
  const option = options[0] ?? '--count=1000';
  if (!/^--count=[1-9]\d*$/.test(option))
    throw new Error('--count=양의정수 형식으로 지정해주세요.');
  const count = Number(option.slice(8));
  if (!Number.isSafeInteger(count) || count > 10000)
    throw new Error('count는 1~10000 범위여야 합니다.');
  return { command: command as 'seed' | 'clear' | 'reset', count };
}

export function generateSeedData(
  count: number,
  now: Date,
  random = Math.random,
) {
  const today = Date.parse(seoulDay(now) + 'T00:00:00+09:00');
  const weights = Array.from({ length: 90 }, (_, age) => {
    const weekday = new Date(today - age * DAY + 9 * 3_600_000).getUTCDay();
    // 통계 화면을 연습할 수 있게 가입자가 없는 날, 가입자가 몰린 날, 가입자가 적은 주말을 섞습니다.
    return age > 1 && age % 13 === 5
      ? 0
      : (1.8 - age / 90) *
          (weekday === 0 || weekday === 6 ? 0.55 : 1) *
          (age % 17 === 3 ? 3 : age % 11 === 7 ? 0.2 : 1) *
          (0.6 + random() * 0.8);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const pickAge = () => {
    let target = random() * totalWeight;
    for (let age = 0; age < 90; age++) {
      target -= weights[age];
      if (target < 0) return age;
    }
    return 89;
  };
  // 회원 수가 적어도 80:15:5 비율에 가깝게 배분하도록 소수점 나머지가 큰 상태부터 한 명씩 더합니다.
  const quotas = [0.8, 0.15, 0.05].map((ratio, index) => ({
    index,
    value: Math.floor(count * ratio),
    remainder: (count * ratio) % 1,
  }));
  let left = count - quotas.reduce((sum, q) => sum + q.value, 0);
  for (const q of [...quotas].sort((a, b) => b.remainder - a.remainder)) {
    if (left-- > 0) q.value++;
  }
  const statuses = [UserStatus.ACTIVE, UserStatus.CREATED, UserStatus.PAUSED];
  const pool = quotas.flatMap((q) =>
    Array<UserStatus>(q.value).fill(statuses[q.index]),
  );
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // 생성할 인원이 충분하면 오늘 가입한 활성 회원과 어제 가입한 회원을 각각 한 명 이상 둡니다.
  const active = pool.indexOf(UserStatus.ACTIVE);
  if (active >= 0) [pool[0], pool[active]] = [pool[active], pool[0]];
  const surnames = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임'];
  const names = [
    '민준',
    '서연',
    '지우',
    '현우',
    '수빈',
    '도윤',
    '하은',
    '서준',
    '지민',
    '예린',
    '준호',
    '소윤',
    '시우',
    '유진',
    '지호',
    '채원',
  ];
  return pool.map((status, index): Omit<User, 'userId' | 'password'> => {
    const age = index < 2 ? index : pickAge();
    const start = today - age * DAY;
    const createdAt = new Date(
      start +
        Math.floor(
          random() * (Math.min(now.getTime(), start + DAY - 1) - start),
        ),
    );
    let lastLoginAt: Date | null = null;
    if (status !== UserStatus.CREATED) {
      const oldest = Math.max(
        createdAt.getTime(),
        now.getTime() - (random() < 0.85 ? 30 : 89) * DAY,
      );
      lastLoginAt = new Date(
        oldest + Math.floor(random() * (now.getTime() - oldest)),
      );
      if (index === 0)
        lastLoginAt = new Date(
          createdAt.getTime() +
            Math.floor(random() * (now.getTime() - createdAt.getTime())),
        );
    }
    const passwordChangedAt = new Date(
      createdAt.getTime() +
        Math.floor(random() * (now.getTime() - createdAt.getTime())),
    );
    return {
      loginId: seedLogin(index),
      name:
        surnames[Math.floor(random() * surnames.length)] +
        names[Math.floor(random() * names.length)],
      // 실제 휴대전화 번호로 사용되지 않도록 만든 테스트용 숫자입니다.
      phone: `000${String(index + 1).padStart(8, '0')}`,
      role: UserRole.MEMBER,
      status,
      createdAt,
      updatedAt: new Date(
        Math.max(
          passwordChangedAt.getTime(),
          lastLoginAt?.getTime() ?? createdAt.getTime(),
        ),
      ),
      passwordChangedAt,
      lastLoginAt,
      deletedAt: null,
      withdrawalReason: null,
    };
  });
}

export async function seedPasswords(rows: Omit<User, 'userId' | 'password'>[]) {
  // 서버와 같은 Argon2id 설정으로 비밀번호를 저장합니다. 이 명령으로 로그인 토큰을 발급하지는 않습니다.
  const crypto = new AuthCryptoService(
    new ConfigService({ JWT_SECRET: randomBytes(32).toString('hex') }),
    new JwtService(),
  );
  const result: Omit<User, 'userId'>[] = [];
  // 비밀번호 해시는 두 개씩 계산해 Argon2가 쓰는 메모리를 약 38 MiB로 제한합니다.
  for (let i = 0; i < rows.length; i += 2) {
    result.push(
      ...(await Promise.all(
        rows.slice(i, i + 2).map(async (row) => ({
          ...row,
          password: await crypto.hash(randomBytes(48).toString('base64url')),
        })),
      )),
    );
  }
  return result;
}
