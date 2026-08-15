import dataSource from '../src/database/data-source';
import { cleanupDemoData, inspectDemoData } from './demo-data.service';

async function run(): Promise<void> {
  try {
    await dataSource.initialize();
    await cleanupDemoData(dataSource, process.env);
    const summary = await inspectDemoData(dataSource);
    process.stdout.write(`Demo cleanup complete.\n${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
