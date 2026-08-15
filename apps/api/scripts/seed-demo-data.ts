import dataSource from '../src/database/data-source';
import { seedDemoData } from './demo-data.service';

async function run(): Promise<void> {
  try {
    await dataSource.initialize();
    const summary = await seedDemoData(dataSource, process.env);
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
