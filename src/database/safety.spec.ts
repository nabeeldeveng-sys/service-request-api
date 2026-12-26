import { DataSource } from 'typeorm';
import { assertSafeToMutate, UnsafeDatabaseError } from './safety';

function dataSourceFor(databaseName: string): DataSource {
  return { query: jest.fn().mockResolvedValue([{ name: databaseName }]) } as unknown as DataSource;
}

const ALLOW_DEV = { DESTRUCTIVE_OPS_ALLOWED_DATABASES: 'service_requests, service_requests_test' };

describe('assertSafeToMutate', () => {
  describe.each(['seed', 'revert'] as const)('%s', (purpose) => {
    it('allows an allow-listed database in development', async () => {
      await expect(
        assertSafeToMutate(dataSourceFor('service_requests'), purpose, {
          NODE_ENV: 'development',
          ...ALLOW_DEV,
        }),
      ).resolves.toBeUndefined();
    });

    it.each([
      ['NODE_ENV unset', {}],
      ['NODE_ENV=production', { NODE_ENV: 'production' }],
      ['NODE_ENV=staging', { NODE_ENV: 'staging' }],
    ])('refuses with %s even if the database is allow-listed', async (_label, env) => {
      await expect(
        assertSafeToMutate(dataSourceFor('service_requests'), purpose, { ...env, ...ALLOW_DEV }),
      ).rejects.toBeInstanceOf(UnsafeDatabaseError);
    });

    it('refuses a database that is not allow-listed, even in development', async () => {
      await expect(
        assertSafeToMutate(dataSourceFor('service_requests_prod'), purpose, {
          NODE_ENV: 'development',
          ...ALLOW_DEV,
        }),
      ).rejects.toThrow('not listed in DESTRUCTIVE_OPS_ALLOWED_DATABASES');
    });

    it('refuses everything when no allow-list is configured', async () => {
      await expect(
        assertSafeToMutate(dataSourceFor('service_requests'), purpose, { NODE_ENV: 'development' }),
      ).rejects.toBeInstanceOf(UnsafeDatabaseError);
    });
  });

  describe('test', () => {
    it('allows a *_test database with NODE_ENV=test', async () => {
      await expect(
        assertSafeToMutate(dataSourceFor('service_requests_test'), 'test', { NODE_ENV: 'test' }),
      ).resolves.toBeUndefined();
    });

    it.each([{}, { NODE_ENV: 'development' }, { NODE_ENV: 'production' }])(
      'refuses outside NODE_ENV=test (%j)',
      async (env) => {
        await expect(
          assertSafeToMutate(dataSourceFor('service_requests_test'), 'test', env),
        ).rejects.toThrow('Tests require NODE_ENV=test');
      },
    );

    it('refuses a database whose name does not end in _test', async () => {
      await expect(
        assertSafeToMutate(dataSourceFor('service_requests'), 'test', { NODE_ENV: 'test' }),
      ).rejects.toThrow('Refusing to run tests against database "service_requests"');
    });
  });
});
