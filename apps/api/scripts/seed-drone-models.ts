import dataSource from '../src/database/data-source';
import { seedDroneModels } from '../src/modules/drone-catalog/drone-model.seed';
import { DroneModel } from '../src/modules/drone-catalog/entities/drone-model.entity';

async function run(): Promise<void> {
  try {
    await dataSource.initialize();
    const inserted = await seedDroneModels(dataSource.getRepository(DroneModel));
    process.stdout.write(`Seeded ${inserted} drone model(s).\n`);
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
