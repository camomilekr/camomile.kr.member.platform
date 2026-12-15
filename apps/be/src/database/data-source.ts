import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { getEnvironmentFilePath } from '../config/environment';
import { createDatabaseOptions } from './database.options';

config({ path: getEnvironmentFilePath(), quiet: true });
const {
  autoLoadEntities: _autoLoadEntities,
  retryAttempts: _retryAttempts,
  ...options
} = createDatabaseOptions(new ConfigService());
void _autoLoadEntities;
void _retryAttempts;
export default new DataSource(options);
