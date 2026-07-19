import { describe, expect, it } from 'vitest';
import type { DeepPartial, FindOptionsWhere, Repository } from 'typeorm';

import { droneModelSeeds, seedDroneModels } from '@api/modules/drone-catalog/drone-model.seed';
import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';

function createRepository(rows: DroneModel[]): Repository<DroneModel> {
  let nextId = rows.length + 1;

  return {
    create: (input: DeepPartial<DroneModel>) => Object.assign(new DroneModel(), input),
    findOneBy: (where: FindOptionsWhere<DroneModel>) => {
      const lookup = where as Readonly<{
        manufacturer?: string;
        modelName?: string;
        version?: number;
      }>;

      return Promise.resolve(
        rows.find(
          (model) =>
            model.manufacturer === lookup.manufacturer &&
            model.modelName === lookup.modelName &&
            model.version === lookup.version,
        ) ?? null,
      );
    },
    save: (model: DroneModel) => {
      model.id = String(nextId++);
      rows.push(model);
      return Promise.resolve(model);
    },
  } as unknown as Repository<DroneModel>;
}

describe('drone model seed', () => {
  it('is idempotent and does not overwrite an existing model version', async () => {
    const rows: DroneModel[] = [];
    const repository = createRepository(rows);

    await expect(seedDroneModels(repository)).resolves.toBe(droneModelSeeds.length);
    expect(rows).toHaveLength(droneModelSeeds.length);
    expect(rows.every((model) => model.manufacturer === 'SkyRoute Demo')).toBe(true);

    const existing = rows[0];

    if (existing === undefined) {
      throw new Error('Expected the seed to create a drone model');
    }

    existing.maxSpeedMps = '999.000';

    await expect(seedDroneModels(repository)).resolves.toBe(0);
    expect(rows).toHaveLength(droneModelSeeds.length);
    expect(existing.maxSpeedMps).toBe('999.000');
  });
});
