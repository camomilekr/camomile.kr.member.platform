import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { DataSource, type EntityManager } from 'typeorm';
import { User } from '../../src/user/user.entity';
import { createTestDatabase, testMigrations } from './test-database';

type Environment = Record<string, string | undefined>;
export type DashboardDatabaseTarget = {
  url: string;
  database: string;
  port: number;
};
const error = (stage: string) =>
  new Error(`Dashboard test database ${stage}; target details omitted`);

// No ambient DB_CONNECTION_STRING, DNS lookup, aliases, query overrides or fallback.
export function dashboardDatabaseTarget(
  env: Environment,
): DashboardDatabaseTarget | null {
  if (
    env.PR15_USE_REAL_DATABASE === undefined ||
    env.PR15_USE_REAL_DATABASE === 'false'
  )
    return null;
  if (env.PR15_USE_REAL_DATABASE !== 'true')
    throw error('requires explicit true or false');
  if (!env.PR15_TEST_DATABASE_URL?.trim()) throw error('URL is required');
  let url: URL;
  try {
    url = new URL(env.PR15_TEST_DATABASE_URL);
  } catch {
    throw error('URL is invalid');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol))
    throw error('requires PostgreSQL');
  const database = url.pathname.slice(1);
  const port = Number(url.port);
  if (
    url.hostname !== '127.0.0.1' ||
    !Number.isInteger(port) ||
    port < 49152 ||
    port > 65535 ||
    !/^pr15_test_[a-f0-9]{32}$/.test(database) ||
    url.username !== 'pr15_test' ||
    !url.password ||
    url.search ||
    url.hash
  )
    throw error('target is not an allowed disposable local database');
  return { url: url.toString(), database, port };
}

export interface DatabaseOwnership {
  database: string;
  serverAddress: string;
  nonce: string;
  createdByThisRun: boolean;
  dispose(): Promise<void>;
}

const execute = promisify(execFile);
// The suite creates a fresh server itself. A URL or a user-supplied marker cannot
// grant ownership of a pre-existing server, even when its database is empty.
async function provision(
  target: DashboardDatabaseTarget,
): Promise<DatabaseOwnership> {
  const nonce = randomUUID().replaceAll('-', '');
  const name = 'pr15-db-' + nonce;
  let endpoint: string;
  try {
    endpoint =
      process.env.DOCKER_HOST ??
      (
        await execute('docker', [
          'context',
          'inspect',
          '--format',
          '{{.Endpoints.docker.Host}}',
        ])
      ).stdout.trim();
    if (!endpoint.startsWith('unix:///'))
      throw error('requires a local Docker daemon');
  } catch {
    throw error('local Docker daemon unavailable');
  }
  const docker = (...args: string[]) =>
    execute('docker', ['--host', endpoint, ...args], {
      timeout: 30000,
      env: {
        ...process.env,
        POSTGRES_PASSWORD: decodeURIComponent(new URL(target.url).password),
      },
    });
  const inspect = async () =>
    JSON.parse(
      (await docker('inspect', '--format', '{{json .}}', name)).stdout,
    ) as {
      Id: string;
      Config: { Labels: Record<string, string> };
      NetworkSettings: {
        Networks: { bridge: { IPAddress: string } };
        Ports: Record<string, { HostIp: string; HostPort: string }[]>;
      };
    };
  const dispose = async () => {
    const details = await inspect();
    if (details.Config.Labels['pr15.test.owner'] !== nonce)
      throw error('resource ownership mismatch');
    await docker('rm', '-f', '-v', details.Id);
  };
  let created = false;
  try {
    // Never reuse an existing container or existing mapped port. No host data mount.
    const result = await docker(
      'run',
      '-d',
      '--pull=never',
      '--name',
      name,
      '--label',
      'pr15.test.owner=' + nonce,
      '--tmpfs',
      '/var/lib/postgresql/data',
      '-p',
      `127.0.0.1:${target.port}:5432`,
      '-e',
      'POSTGRES_PASSWORD',
      '-e',
      'POSTGRES_USER=pr15_test',
      '-e',
      'POSTGRES_DB=' + target.database,
      'postgres:17',
      '-c',
      'pr15.owner=' + nonce,
    );
    created = true;
    const details = await inspect();
    const binding = details.NetworkSettings.Ports['5432/tcp'];
    if (
      details.Id !== result.stdout.trim() ||
      details.Config.Labels['pr15.test.owner'] !== nonce ||
      binding?.length !== 1 ||
      binding[0].HostIp !== '127.0.0.1' ||
      binding[0].HostPort !== String(target.port)
    )
      throw error('resource ownership mismatch');
    let ready = false;
    for (let i = 0; i < 50; i++) {
      try {
        await docker(
          'exec',
          name,
          'pg_isready',
          '-h',
          '127.0.0.1',
          '-U',
          'pr15_test',
          '-d',
          target.database,
        );
        ready = true;
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    if (!ready) throw error('server did not become ready');
    return {
      database: target.database,
      serverAddress: details.NetworkSettings.Networks.bridge.IPAddress,
      createdByThisRun: true,
      nonce,
      dispose,
    };
  } catch {
    // A failed port binding may leave a newly created stopped container. Only a
    // matching unpredictable label permits its removal; never delete by URL.
    if (!created) {
      try {
        created = (await inspect()).Config.Labels['pr15.test.owner'] === nonce;
      } catch {
        /* no owned resource */
      }
    }
    if (created) await dispose();
    throw error('disposable resource initialization failed');
  }
}

export const targetInspectionSql = `SELECT current_database() AS database,
  current_setting('pr15.owner', true) AS nonce,
  current_user AS username, host(inet_server_addr()) AS address, inet_server_port() AS port,
  (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) AS owner,
  (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%') AS objects,
  (SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('public','pg_catalog','information_schema')
   AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp_%') AS extra_schemas`;

export type DashboardDatabaseDependencies = {
  memory(): DataSource;
  provision(target: DashboardDatabaseTarget): Promise<DatabaseOwnership>;
  real(target: DashboardDatabaseTarget): DataSource;
};
const defaults: DashboardDatabaseDependencies = {
  memory: createTestDatabase,
  provision,
  real: (target) =>
    new DataSource({
      type: 'postgres',
      url: target.url,
      ssl: false,
      poolSize: 5,
      entities: [User],
      migrations: testMigrations,
      synchronize: false,
      migrationsRun: false,
      dropSchema: false,
      installExtensions: false,
      connectTimeoutMS: 5000,
    }),
};

export function dashboardDatabase(env: Environment, dependencies = defaults) {
  let db: DataSource | undefined;
  let ownership: DatabaseOwnership | undefined;
  let target: DashboardDatabaseTarget | null = null;
  let ready = false;
  let initialized = false;
  let failureStage: string | undefined;
  let stage = 'configuration';
  async function verify(manager: EntityManager, initial: boolean) {
    const rows: unknown = await manager.query(targetInspectionSql);
    const row =
      Array.isArray(rows) && rows.length === 1
        ? (rows[0] as Record<string, unknown>)
        : undefined;
    if (
      !target ||
      !ownership?.createdByThisRun ||
      ownership.database !== target.database ||
      !ownership.serverAddress ||
      !ownership.nonce ||
      !row ||
      row.nonce !== ownership.nonce ||
      row.database !== target.database ||
      row.username !== 'pr15_test' ||
      row.owner !== 'pr15_test' ||
      row.address !== ownership.serverAddress ||
      row.port !== 5432 ||
      row.extra_schemas !== 0 ||
      (initial && row.objects !== 0)
    )
      throw error('ownership or target verification failed');
  }

  async function close() {
    ready = false;
    initialized = false;
    try {
      if (db?.isInitialized) await db.destroy();
    } finally {
      if (ownership) {
        const resource = ownership;
        await resource.dispose();
        ownership = undefined;
      }
    }
  }
  return {
    get ready() {
      return ready;
    },
    get failureStage() {
      return failureStage;
    },
    async start() {
      try {
        target = dashboardDatabaseTarget(env);
        stage = 'provision';
        if (target) ownership = await dependencies.provision(target);
        db = target ? dependencies.real(target) : dependencies.memory();
        stage = 'connection';
        await db.initialize();
        if (target) {
          stage = 'read-only verification';
          await db.transaction(async (manager) => {
            await manager.query('SET TRANSACTION READ ONLY');
            await verify(manager, true);
          });
        }
        stage = 'migrations';
        await db.runMigrations();
        initialized = true;
        return db;
      } catch {
        failureStage = stage;
        await close();
        throw error('initialization failed at ' + stage);
      }
    },
    activate() {
      if (!initialized || failureStage)
        throw error('suite initialization is incomplete');
      ready = true;
    },
    async failInitialization() {
      failureStage ??= 'suite';
      await close();
    },
    // beforeEach/afterAll may run after beforeAll fails. They cannot authorize
    // cleanup just because a DataSource or Nest application object exists.
    async cleanup(action: (manager: EntityManager) => Promise<void>) {
      if (!ready || !db?.isInitialized) return;
      if (!target) return action(db.manager);
      // Pin verification and cleanup to the same PostgreSQL connection.
      try {
        await db.transaction(async (manager) => {
          await verify(manager, false);
          await action(manager);
        });
      } catch {
        ready = false;
        failureStage = 'cleanup';
        throw error('cleanup failed');
      }
    },
    close,
  };
}
