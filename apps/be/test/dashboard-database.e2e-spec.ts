import type { DataSource } from 'typeorm';
import {
  dashboardDatabase,
  dashboardDatabaseTarget,
  targetInspectionSql,
  type DatabaseOwnership,
} from './helpers/dashboard-database';

// All unsafe targets and failure cases use fakes. This file never opens a socket.
const name = 'pr15_test_' + 'a'.repeat(32);
const url = `postgresql://pr15_test:do-not-print@127.0.0.1:55439/${name}`;
const enabled = { PR15_USE_REAL_DATABASE: 'true', PR15_TEST_DATABASE_URL: url };
function setup() {
  const events: string[] = [];
  const row: Record<string, unknown> = {
    database: name,
    nonce: 'this-run',
    username: 'pr15_test',
    owner: 'pr15_test',
    address: '172.17.0.2',
    port: 5432,
    objects: 0,
    extra_schemas: 0,
  };
  const fake = {
    isInitialized: false,
    initialize: jest.fn(async () => {
      events.push('connect');
      fake.isInitialized = true;
    }),
    query: jest.fn(async (sql: string) => {
      events.push(sql);
      return sql === targetInspectionSql ? [row] : [];
    }),
    transaction: async (
      work: (manager: {
        query: (sql: string) => Promise<unknown>;
      }) => Promise<void>,
    ): Promise<void> => {
      await work({ query: fake.query });
    },
    runMigrations: jest.fn(async () => {
      events.push('migrate');
    }),
    destroy: jest.fn(async () => {
      events.push('close');
      fake.isInitialized = false;
    }),
  };
  const ownership: DatabaseOwnership = {
    database: name,
    nonce: 'this-run',
    serverAddress: '172.17.0.2',
    createdByThisRun: true,
    dispose: jest.fn(async () => {
      events.push('dispose');
    }),
  };
  const deps = {
    memory: jest.fn(() => fake as unknown as DataSource),
    real: jest.fn(() => fake as unknown as DataSource),
    provision: jest.fn(async () => {
      events.push('provision');
      return ownership;
    }),
  };
  const cleanup = jest.fn(async () => {
    events.push('DELETE');
  });
  return { fake, ownership, deps, cleanup, events, row };
}

describe('Dashboard PostgreSQL protection v3 A1-A7 (no network)', () => {
  it.each([
    {},
    { PR15_TEST_DATABASE_URL: url },
    { PR15_USE_REAL_DATABASE: 'false', PR15_TEST_DATABASE_URL: url },
    { PR15_USE_REAL_DATABASE: 'false', PR15_TEST_DATABASE_URL: 'malformed' },
  ])('A1 stays on PGlite without explicit opt-in: %j', async (env) => {
    const t = setup();
    const guard = dashboardDatabase(env, t.deps);
    await guard.start();
    expect(t.deps.memory).toHaveBeenCalledTimes(1);
    expect(t.deps.real).not.toHaveBeenCalled();
    expect(t.deps.provision).not.toHaveBeenCalled();
    expect(t.fake.query).not.toHaveBeenCalled();
    await guard.close();
    expect(t.fake.destroy).toHaveBeenCalledTimes(1);
  });

  it.each([
    undefined,
    '',
    ' ',
    'not-a-url-do-not-print',
    'https://secret@example.invalid/secret',
    'sqlite:///secret',
  ])(
    'A2/A5 rejects invalid configuration without external connection (case %#)',
    async (value) => {
      const t = setup();
      const guard = dashboardDatabase(
        {
          ...enabled,
          PR15_TEST_DATABASE_URL: value,
          DB_CONNECTION_STRING:
            'postgresql://private:private@production.invalid/private',
        },
        t.deps,
      );
      await expect(guard.start()).rejects.toThrow('configuration');
      for (let i = 0; i < 2; i++) await guard.cleanup(t.cleanup);
      await guard.close();
      expect(t.deps.real).not.toHaveBeenCalled();
      expect(t.deps.memory).not.toHaveBeenCalled();
      expect(t.deps.provision).not.toHaveBeenCalled();
      expect(t.fake.initialize).not.toHaveBeenCalled();
      expect(t.fake.runMigrations).not.toHaveBeenCalled();
      expect(t.fake.query).not.toHaveBeenCalled();
      expect(t.cleanup).not.toHaveBeenCalled();
      try {
        dashboardDatabaseTarget({ ...enabled, PR15_TEST_DATABASE_URL: value });
      } catch (error) {
        expect(String(error)).not.toContain('do-not-print');
        expect(String(error)).not.toContain('://');
      }
    },
  );
  it.each(['1', 'TRUE', 'yes', ''])(
    'A2 rejects ambiguous opt-in %j',
    (value) => {
      expect(() =>
        dashboardDatabaseTarget({ ...enabled, PR15_USE_REAL_DATABASE: value }),
      ).toThrow('explicit');
    },
  );
  it.each([
    url.replace('127.0.0.1', 'production.invalid'),
    url.replace('127.0.0.1', 'localhost'),
    url.replace('127.0.0.1', '127.0.0.2'),
    url.replace('127.0.0.1', '[::1]'),
    url.replace(name, 'development'),
    url.replace(name, 'production_test'),
    url.replace(name, 'test'),
    url.replace(name, 'pr15_test_existing'),
    url.replace(name, 'other_test_' + 'a'.repeat(32)),
    url.replace('55439', '5432'),
    url.replace('55439', '22'),
    url + '?host=production.invalid',
    url + '?sslmode=disable',
    url + '#private',
    url.replace('pr15_test:', 'postgres:'),
  ])(
    'A3/A5 refuses unsafe target before provisioning or connecting (case %#)',
    async (value) => {
      const t = setup();
      const guard = dashboardDatabase(
        { ...enabled, PR15_TEST_DATABASE_URL: value },
        t.deps,
      );
      await expect(guard.start()).rejects.toThrow('configuration');
      await guard.cleanup(t.cleanup);
      await guard.close();
      expect(t.deps.provision).not.toHaveBeenCalled();
      expect(t.deps.real).not.toHaveBeenCalled();
      expect(t.fake.initialize).not.toHaveBeenCalled();
      expect(t.fake.runMigrations).not.toHaveBeenCalled();
      expect(t.fake.query).not.toHaveBeenCalled();
      expect(t.cleanup).not.toHaveBeenCalled();
    },
  );

  it.each([
    { database: 'other' },
    { nonce: 'other-run' },
    { username: 'other' },
    { owner: 'other' },
    { address: 'other' },
    { port: 5433 },
    { objects: 1 },
    { objects: undefined },
    { extra_schemas: 1 },
  ])(
    'A4/A5 refuses a mismatched, nonempty or unverifiable actual target (case %#)',
    async (patch) => {
      const t = setup();
      Object.assign(t.row, patch);
      const guard = dashboardDatabase(enabled, t.deps);
      await expect(guard.start()).rejects.toThrow('read-only verification');
      await guard.cleanup(t.cleanup);
      await guard.cleanup(t.cleanup);
      await guard.close();
      expect(t.fake.query.mock.calls.map(([sql]) => sql)).toEqual([
        'SET TRANSACTION READ ONLY',
        targetInspectionSql,
      ]);
      expect(t.fake.runMigrations).not.toHaveBeenCalled();
      expect(t.cleanup).not.toHaveBeenCalled();
      expect(t.fake.destroy).toHaveBeenCalledTimes(1);
      expect(t.ownership.dispose).toHaveBeenCalledTimes(1);
      expect(guard.ready).toBe(false);
      expect(guard.failureStage).toBe('read-only verification');
    },
  );
  it.each([
    'unowned',
    'wrong-database',
    'no-address',
    'no-row',
    'query-failure',
  ])(
    'A4/A5 refuses empty databases without complete ownership evidence: %s',
    async (mode) => {
      const t = setup();
      if (mode === 'unowned') t.ownership.createdByThisRun = false;
      if (mode === 'wrong-database') t.ownership.database = 'other';
      if (mode === 'no-address') t.ownership.serverAddress = '';
      if (mode === 'no-row') t.fake.query.mockImplementation(async () => []);
      if (mode === 'query-failure')
        t.fake.query.mockImplementation(async (sql) => {
          if (sql === targetInspectionSql) throw new Error('secret-real-url');
          return [];
        });
      const guard = dashboardDatabase(enabled, t.deps);
      await expect(guard.start()).rejects.toThrow('read-only verification');
      await guard.cleanup(t.cleanup);
      await guard.close();
      expect(t.fake.runMigrations).not.toHaveBeenCalled();
      expect(t.cleanup).not.toHaveBeenCalled();
      expect(t.fake.destroy).toHaveBeenCalledTimes(1);
      expect(t.ownership.dispose).toHaveBeenCalledTimes(1);
    },
  );
  it.each(['provision', 'connection', 'migrations', 'suite'])(
    'A6 closes resources and never deletes data after failed %s initialization',
    async (stage) => {
      const t = setup();
      if (stage === 'provision')
        t.deps.provision.mockRejectedValueOnce(new Error('secret'));
      if (stage === 'connection')
        t.fake.initialize.mockImplementationOnce(async () => {
          t.fake.isInitialized = true;
          throw new Error('secret');
        });
      if (stage === 'migrations')
        t.fake.runMigrations.mockRejectedValueOnce(new Error('secret'));
      const guard = dashboardDatabase(enabled, t.deps);
      if (stage === 'suite')
        await guard.start(); // Nest initialization fails before activate().
      else
        await expect(guard.start()).rejects.toThrow(
          'initialization failed at ' + stage,
        );
      await guard.cleanup(t.cleanup);
      await guard.failInitialization();
      await guard.cleanup(t.cleanup);
      await guard.close();
      expect(guard.ready).toBe(false);
      expect(guard.failureStage).toBe(stage);
      expect(t.cleanup).not.toHaveBeenCalled();
      if (stage !== 'provision')
        expect(t.fake.destroy).toHaveBeenCalledTimes(1);
      if (stage === 'connection')
        expect(t.fake.runMigrations).not.toHaveBeenCalled();
      expect(
        t.fake.query.mock.calls.every(
          ([sql]) =>
            sql === 'SET TRANSACTION READ ONLY' || sql === targetInspectionSql,
        ),
      ).toBe(true);
      expect(() => guard.activate()).toThrow('incomplete');
    },
  );
  it.each(['nonce', 'database', 'owner', 'address', 'username', 'port'])(
    'blocks cleanup after %s changes even after successful startup',
    async (field) => {
      const t = setup();
      const guard = dashboardDatabase(enabled, t.deps);
      await guard.start();
      guard.activate();
      t.row.objects = 10;
      await guard.cleanup(t.cleanup);
      t.row[field] = 'changed';
      await expect(guard.cleanup(t.cleanup)).rejects.toThrow('cleanup failed');
      await guard.cleanup(t.cleanup);
      expect(t.cleanup).toHaveBeenCalledTimes(1);
      expect(guard.ready).toBe(false);
      await guard.close();
      expect(t.ownership.dispose).toHaveBeenCalledTimes(1);
    },
  );
  it('A7 permits migration only after ownership/target/empty checks, and cleanup only after complete suite initialization', async () => {
    const t = setup();
    const guard = dashboardDatabase(enabled, t.deps);
    const db = await guard.start();
    expect(db).toBe(t.fake);
    expect(t.events).toEqual([
      'provision',
      'connect',
      'SET TRANSACTION READ ONLY',
      targetInspectionSql,
      'migrate',
    ]);
    await guard.cleanup(t.cleanup);
    expect(t.cleanup).not.toHaveBeenCalled();
    guard.activate();
    await guard.cleanup(t.cleanup);
    expect(t.cleanup).toHaveBeenCalledTimes(1);
    await guard.close();
    await guard.cleanup(t.cleanup);
    await guard.close();
    expect(t.cleanup).toHaveBeenCalledTimes(1);
    expect(t.fake.destroy).toHaveBeenCalledTimes(1);
    expect(t.ownership.dispose).toHaveBeenCalledTimes(1);
  });
});
