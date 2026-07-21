import dataSource from '../src/database/data-source';
import { seedSafetyRules } from '../src/modules/safety-rules/safety-rule.seed';

async function run(): Promise<void> {
  try {
    await dataSource.initialize();
    const summary = await seedSafetyRules(dataSource);
    process.stdout.write(
      `Safety rule seed complete: ${summary.inserted} inserted, ${summary.skipped} skipped.\n`,
    );
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
