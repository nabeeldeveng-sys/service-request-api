import { randomBytes } from 'crypto';
import { config } from 'dotenv';
import { existsSync } from 'fs';
import { join } from 'path';

const invokedWith = process.env.NODE_ENV;
if (invokedWith && invokedWith !== 'test') {
  throw new Error(`Refusing to run tests with NODE_ENV=${invokedWith}; unset it or use test`);
}
// set before dotenv so a NODE_ENV=development in .env cannot apply to tests
process.env.NODE_ENV = 'test';

const root = join(__dirname, '..');
config({
  path: existsSync(join(root, '.env')) ? join(root, '.env') : join(root, '.env.example'),
  quiet: true,
});

process.env.DATABASE_NAME = process.env.TEST_DATABASE_NAME || 'service_requests_test';
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
process.env.LOGIN_RATE_LIMIT = '1000';
