import { fingerprint } from './seed-runner';

/** Validate routing fields separately: pooler hosts alone do not identify a project. */
export function seedTarget(env: NodeJS.ProcessEnv) {
  let url: URL;
  try {
    url = new URL(env.DB_CONNECTION_STRING ?? '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error();
    // pg URL query parameters can override authority routing fields.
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
  // Password, URL spelling and TLS parameters never change ownership identity.
  return fingerprint(
    JSON.stringify(['seed-db-v2', host, port, database, user]),
  );
}
