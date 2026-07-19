import type { Repository } from 'typeorm';

import type { DroneModel } from './entities/drone-model.entity';
import { DroneModelStatus } from './entities/drone-model.enums';

export type DroneModelSeed = Readonly<{
  cruiseSpeedMps: string;
  manufacturer: string;
  maxSpeedMps: string;
  maxWindSpeedMps: string;
  modelName: string;
  nominalFlightMinutes: string;
  version: number;
  weightKg: string;
}>;

// These intentionally branded demo profiles are not manufacturer specifications.
export const droneModelSeeds: readonly DroneModelSeed[] = [
  {
    manufacturer: 'SkyRoute Demo',
    modelName: 'Scout',
    version: 1,
    weightKg: '0.895',
    cruiseSpeedMps: '10.000',
    maxSpeedMps: '16.000',
    maxWindSpeedMps: '10.000',
    nominalFlightMinutes: '24.00',
  },
  {
    manufacturer: 'SkyRoute Demo',
    modelName: 'Surveyor',
    version: 1,
    weightKg: '1.420',
    cruiseSpeedMps: '12.000',
    maxSpeedMps: '18.000',
    maxWindSpeedMps: '12.000',
    nominalFlightMinutes: '28.00',
  },
  {
    manufacturer: 'SkyRoute Demo',
    modelName: 'Trainer',
    version: 1,
    weightKg: '0.620',
    cruiseSpeedMps: '8.000',
    maxSpeedMps: '12.000',
    maxWindSpeedMps: '8.000',
    nominalFlightMinutes: '20.00',
  },
];

export async function seedDroneModels(repository: Repository<DroneModel>): Promise<number> {
  let inserted = 0;

  for (const seed of droneModelSeeds) {
    const existing = await repository.findOneBy({
      manufacturer: seed.manufacturer,
      modelName: seed.modelName,
      version: seed.version,
    });

    if (existing !== null) {
      continue;
    }

    await repository.save(
      repository.create({
        ...seed,
        archivedAt: null,
        status: DroneModelStatus.ACTIVE,
      }),
    );
    inserted += 1;
  }

  return inserted;
}
