import dataSource from '../src/database/data-source';

async function checkMigrations(): Promise<void> {
  try {
    await dataSource.initialize();

    if (await dataSource.showMigrations()) {
      throw new Error('Pending database migrations detected');
    }

    process.stdout.write('No pending database migrations.\n');
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

void checkMigrations().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
