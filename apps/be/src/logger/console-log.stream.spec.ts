import pino from 'pino';
import { createConsoleLogStream } from './console-log.stream';
import { loggerOptions } from './logger.config';

describe('Console log output', () => {
  const time = new Date(2026, 11, 15, 14, 30, 5, 7).getTime();

  function createLogger(colorize: boolean) {
    const write = jest.fn();
    const logger = pino(
      { ...loggerOptions, level: 'trace', timestamp: () => `,"time":${time}` },
      createConsoleLogStream({ write }, colorize),
    );
    return { logger, write };
  }

  it('formats actual Pino records with local time, milliseconds and JSON fields', () => {
    const { logger, write } = createLogger(false);
    logger
      .child({ context: 'ExampleService' })
      .info({ body: { id: 1 } }, '완료');

    expect(write).toHaveBeenCalledWith(
      '[2026-12-15 14:30:05:007] INFO : 완료 : ' +
        '{"context":"ExampleService","body":{"id":1}}\n',
    );
  });

  it.each([
    ['trace', 90],
    ['debug', 34],
    ['info', 32],
    ['warn', 33],
    ['error', 31],
    ['fatal', 35],
  ] as const)('colors the timestamp and %s level', (level, code) => {
    const { logger, write } = createLogger(true);
    logger[level]('message');

    expect(write).toHaveBeenCalledWith(
      `\u001b[36m[2026-12-15 14:30:05:007]\u001b[0m ` +
        `\u001b[${code}m${level.toUpperCase()}\u001b[0m : message : {}\n`,
    );
  });

  it('preserves serialized errors and escapes line breaks', () => {
    const { logger, write } = createLogger(false);
    logger.error({ err: new Error('failure') }, 'first\r\nsecond');

    const line = write.mock.calls[0][0] as string;
    expect(line).toContain('ERROR : first\\r\\nsecond : ');
    expect(line).toContain('"message":"failure"');
    expect(line).toContain('"stack":');
    expect(line.trimEnd().split('\n')).toHaveLength(1);
  });
});
