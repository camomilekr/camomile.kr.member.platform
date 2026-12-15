import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PARAMS_PROVIDER_TOKEN } from 'nestjs-pino';
import { LoggerModule } from '../src/logger/logger.module';

describe('Logger configuration (e2e)', () => {
  it('reads LOG_LEVEL from ConfigService after environment loading', async () => {
    const module = await Test.createTestingModule({ imports: [LoggerModule] })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService({ LOG_LEVEL: 'warn' }))
      .compile();

    try {
      expect(module.get(PARAMS_PROVIDER_TOKEN)).toMatchObject({
        pinoHttp: [{ level: 'warn' }, { write: expect.any(Function) }],
      });
    } finally {
      await module.close();
    }
  });
});
