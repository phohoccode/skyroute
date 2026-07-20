import dataSource from '../src/database/data-source';
import { RestrictedZoneImportService } from '../src/modules/restricted-zones/restricted-zone-import.service';
import { seedRestrictedZones } from '../src/modules/restricted-zones/restricted-zone.seed';

async function run(): Promise<void> {
  try {
    await dataSource.initialize();
    const summary = await seedRestrictedZones(new RestrictedZoneImportService(dataSource));
    process.stdout.write(
      `Restricted zone seed complete: ${summary.inserted} inserted, ${summary.skipped} skipped.\n`,
    );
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
