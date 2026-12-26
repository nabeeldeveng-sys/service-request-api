import dataSource from '../config/data-source';
import { assertSafeToMutate } from './safety';

async function main(): Promise<void> {
  await dataSource.initialize();
  try {
    await assertSafeToMutate(dataSource, 'revert');
    await dataSource.undoLastMigration({ transaction: 'each' });
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
