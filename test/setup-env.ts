import { config } from 'dotenv';
import { existsSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..');
config({
  path: existsSync(join(root, '.env')) ? join(root, '.env') : join(root, '.env.example'),
  quiet: true,
});

process.env.NODE_ENV = 'test';
process.env.DATABASE_NAME = process.env.TEST_DATABASE_NAME ?? 'service_requests_test';
process.env.LOGIN_RATE_LIMIT = '1000';
