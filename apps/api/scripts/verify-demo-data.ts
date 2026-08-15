import dataSource from '../src/database/data-source';
import { assertDemoSeedAllowed, inspectDemoData } from './demo-data.service';

async function run(): Promise<void> {
  assertDemoSeedAllowed(process.env);
  try {
    await dataSource.initialize();
    const summary = await inspectDemoData(dataSource);
    if (Object.values(summary.integrity).some((value) => value !== 0)) {
      throw new Error(`Demo integrity failed: ${JSON.stringify(summary.integrity)}`);
    }
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
