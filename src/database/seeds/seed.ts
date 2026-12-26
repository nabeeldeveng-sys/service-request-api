import dataSource from '../../config/data-source';
import { assertSafeToMutate } from '../safety';
import { SEED_PASSWORD, SEED_USERS, seedUsers } from './seed-users';

async function main(): Promise<void> {
  await dataSource.initialize();
  try {
    await assertSafeToMutate(dataSource, 'seed');
    await seedUsers(dataSource);
    console.table(
      SEED_USERS.map(({ email, role, availability }) => ({ email, role, availability })),
    );
    console.log(`All seeded accounts use the password: ${SEED_PASSWORD}`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
