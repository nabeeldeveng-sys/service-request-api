import { join } from 'path';
import { DataSourceOptions } from 'typeorm';
import { ServiceRequest } from '../requests/entities/service-request.entity';
import { User } from '../users/entities/user.entity';

export interface DatabaseEnv {
  DATABASE_HOST: string;
  DATABASE_PORT: number;
  DATABASE_USER: string;
  DATABASE_PASSWORD: string;
  DATABASE_NAME: string;
}

export function buildDataSourceOptions(env: DatabaseEnv): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DATABASE_HOST,
    port: Number(env.DATABASE_PORT),
    username: env.DATABASE_USER,
    password: env.DATABASE_PASSWORD,
    database: env.DATABASE_NAME,
    entities: [User, ServiceRequest],
    migrations: [join(__dirname, '..', 'database', 'migrations', '*.{ts,js}')],
    uuidExtension: 'pgcrypto',
    synchronize: false,
    migrationsRun: false,
  };
}
