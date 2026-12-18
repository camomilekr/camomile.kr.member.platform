import { fingerprint } from './seed-runner';

/** Supabase 연결 중계 서버는 여러 프로젝트가 공유하므로 호스트뿐 아니라 실제 접속 대상 정보도 확인합니다. */
export function seedTarget(env: NodeJS.ProcessEnv) {
  let url: URL;
  try {
    url = new URL(env.DB_CONNECTION_STRING ?? '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error();
    // pg 드라이버는 URL의 쿼리 옵션을 우선할 수 있으므로 호스트·사용자·DB를 바꾸는 옵션도 검사합니다.
    if (
      [...url.searchParams.keys()].some(
        (key) => !['sslmode', 'sslcert', 'sslkey', 'sslrootcert'].includes(key),
      )
    )
      throw new Error();
  } catch {
    throw new Error('Seed DB URL 또는 query 설정이 올바르지 않습니다.');
  }
  const host = url.hostname.toLowerCase();
  const port = url.port || '5432';
  const user = decodeURIComponent(url.username);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!env.SEED_DB_NAME || env.SEED_DB_NAME !== database)
    throw new Error('SEED_DB_NAME이 접속 설정과 일치해야 합니다.');
  if (!env.SEED_DB_HOST || env.SEED_DB_HOST.toLowerCase() !== host)
    throw new Error(
      'Seed 대상 호스트 검증에 실패했습니다. SEED_DB_HOST를 확인해주세요.',
    );
  if ((env.SEED_DB_PORT ?? '5432') !== port)
    throw new Error(
      'Seed 대상 포트 검증에 실패했습니다. SEED_DB_PORT를 확인해주세요.',
    );
  if (!env.SEED_DB_USER || env.SEED_DB_USER !== user)
    throw new Error(
      'Seed 대상 사용자 검증에 실패했습니다. SEED_DB_USER를 확인해주세요.',
    );
  const direct = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(host);
  const pooler = host.endsWith('.pooler.supabase.com');
  if (direct || pooler) {
    const project = env.SEED_DB_PROJECT_REF;
    if (
      !project ||
      !/^[a-z0-9]+$/.test(project) ||
      (direct ? direct[1] !== project : !user.endsWith('.' + project))
    )
      throw new Error(
        'Seed Supabase 프로젝트 검증에 실패했습니다. SEED_DB_PROJECT_REF를 확인해주세요.',
      );
  } else if (env.SEED_DB_PROJECT_REF) {
    throw new Error('Seed 프로젝트 ref를 확인할 수 없는 호스트입니다.');
  }
  // 비밀번호나 URL 표기, TLS 옵션이 바뀌어도 같은 DB로 판단하도록 접속 대상 정보만 식별값에 사용합니다.
  return fingerprint(
    JSON.stringify(['seed-db-v2', host, port, database, user]),
  );
}
