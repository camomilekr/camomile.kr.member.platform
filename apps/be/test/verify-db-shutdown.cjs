/* eslint-disable @typescript-eslint/no-require-imports -- Instrument the CommonJS production entrypoint before loading it. */
// Opt-in integration check. Uses .env.dev and read-only SQL; no production routes.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');

async function runChild() {
  const { NestFactory } = require('@nestjs/core');
  const { DataSource } = require('typeorm');
  const { HealthService } = require('../dist/health/health.service');
  const create = NestFactory.create.bind(NestFactory);
  NestFactory.create = async (...args) => {
    const app = await create(...args);
    const database = app.get(DataSource);
    const pool = database.driver.master;
    const destroy = database.destroy.bind(database);
    database.destroy = async () => {
      process.send({ event: 'database-closing' });
      await destroy();
      process.send({
        event: 'database-closed',
        initialized: database.isInitialized,
        poolEnded: pool.ended,
        connections: pool.totalCount,
      });
    };
    const health = app.get(HealthService);
    const stop = health.onModuleDestroy.bind(health);
    health.onModuleDestroy = () => {
      stop();
      process.send({ event: 'not-ready', ready: health.isReady() });
    };
    app.getHttpAdapter().get('/__test__/db-query', async (_req, res) => {
      const runner = database.createQueryRunner();
      try {
        await runner.connect();
        process.send({ event: 'query-started' });
        await runner.query('SELECT pg_sleep(0.5)');
        const result = await runner.query('SELECT 1 AS ok');
        process.send({ event: 'query-finished' });
        res.on('finish', () => process.send({ event: 'http-finished' }));
        res.json({ ok: result[0].ok });
      } catch {
        res.status(500).json({ status: 'failed' });
      } finally {
        await runner.release();
        process.send({ event: 'query-runner-released' });
      }
    });
    app.getHttpServer().once('listening', () => {
      process.send({
        event: 'listening',
        port: app.getHttpServer().address().port,
      });
    });
    return app;
  };
  require('../dist/main');
}

async function runParent(signal) {
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  const child = spawn(process.execPath, [__filename, '--child'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'development', PORT: String(port) },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  const messages = [];
  const waiters = new Map();
  child.on('message', (message) => {
    messages.push(message);
    waiters.get(message.event)?.(message);
  });
  const exited = once(child, 'exit');
  const deadline = setTimeout(() => child.kill('SIGKILL'), 20000);
  const waitFor = (event) =>
    Promise.race([
      messages.some((message) => message.event === event)
        ? Promise.resolve(messages.find((message) => message.event === event))
        : new Promise((resolve) => waiters.set(event, resolve)),
      exited.then(() => {
        throw new Error('Child exited before ' + event);
      }),
    ]);
  try {
    await waitFor('listening');
    const base = 'http://127.0.0.1:' + port;
    assert.equal((await fetch(base + '/health/ready')).status, 200);
    const responsePromise = fetch(base + '/__test__/db-query');
    await waitFor('query-started');
    child.kill(signal);
    const response = await responsePromise;
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: 1 });
    const [, exitSignal] = await exited;
    assert.equal(exitSignal, signal);
    const order = messages.map((message) => message.event);
    const index = (event) => {
      assert.ok(order.includes(event), 'Missing event: ' + event);
      return order.indexOf(event);
    };
    assert.ok(index('query-started') < index('not-ready'));
    assert.ok(index('not-ready') < index('query-finished'));
    assert.ok(index('http-finished') < index('database-closing'));
    assert.ok(index('query-runner-released') < index('database-closing'));
    assert.ok(index('database-closing') < index('database-closed'));
    assert.equal(
      messages.find((message) => message.event === 'not-ready').ready,
      false,
    );
    assert.deepEqual(
      messages.find((message) => message.event === 'database-closed'),
      {
        event: 'database-closed',
        initialized: false,
        poolEnded: true,
        connections: 0,
      },
    );
    console.log(
      signal +
        ': active DB request completed, pool closed with 0 connections, then process exited',
    );
  } finally {
    clearTimeout(deadline);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await exited;
    }
  }
}

if (process.argv.includes('--child')) {
  runChild().catch(() => {
    process.exitCode = 1;
  });
} else {
  (async () => {
    await runParent('SIGINT');
    await runParent('SIGTERM');
  })().catch((error) => {
    // Do not print driver errors, connection strings, or credentials.
    console.error('Database shutdown verification failed: ' + error.message);
    process.exitCode = 1;
  });
}
