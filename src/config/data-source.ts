import { config } from 'dotenv';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from './database.config';
import { validateEnv } from './env.validation';

config({ quiet: true });

export default new DataSource(buildDataSourceOptions(validateEnv(process.env)));
