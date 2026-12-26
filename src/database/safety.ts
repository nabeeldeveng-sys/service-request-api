import { DataSource } from 'typeorm';

export type DestructivePurpose = 'seed' | 'revert' | 'test';

export class UnsafeDatabaseError extends Error {}

const LOCAL_ENVIRONMENTS = ['development', 'test'];

export async function assertSafeToMutate(
  dataSource: DataSource,
  purpose: DestructivePurpose,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  // ask the server rather than trusting config, so a mis-pointed host or url is still caught
  const [{ name }] = await dataSource.query<{ name: string }[]>(
    'SELECT current_database() AS name',
  );

  if (purpose === 'test') {
    if (env.NODE_ENV !== 'test') {
      throw new UnsafeDatabaseError(`Tests require NODE_ENV=test (got ${env.NODE_ENV ?? 'unset'})`);
    }
    if (!name.endsWith('_test')) {
      throw new UnsafeDatabaseError(
        `Refusing to run tests against database "${name}"; test databases must end in "_test"`,
      );
    }
    return;
  }

  if (!env.NODE_ENV || !LOCAL_ENVIRONMENTS.includes(env.NODE_ENV)) {
    throw new UnsafeDatabaseError(
      `Refusing to ${purpose}: NODE_ENV must be explicitly set to development or test (got ${env.NODE_ENV ?? 'unset'})`,
    );
  }

  const allowed = (env.DESTRUCTIVE_OPS_ALLOWED_DATABASES ?? '')
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
  if (!allowed.includes(name)) {
    throw new UnsafeDatabaseError(
      `Refusing to ${purpose} database "${name}": it is not listed in DESTRUCTIVE_OPS_ALLOWED_DATABASES`,
    );
  }
}
