import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { CreateDroneDomainSchema1784520000000 } from '@api/database/migrations/1784520000000-CreateDroneDomainSchema';
import { StrengthenUserDroneConfigurationConstraints1784521000000 } from '@api/database/migrations/1784521000000-StrengthenUserDroneConfigurationConstraints';
import { StrengthenBatteryLifecycleConstraints1784522000000 } from '@api/database/migrations/1784522000000-StrengthenBatteryLifecycleConstraints';
import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import { Battery } from '@api/modules/user-drones/entities/battery.entity';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import { BatteryStatus, UserDroneStatus } from '@api/modules/user-drones/entities/user-drone.enums';

describe('drone domain schema metadata', () => {
  const metadata = getMetadataArgsStorage();

  it('defines versioned drone models with an active-list index and archive field', () => {
    const table = metadata.tables.find((item) => item.target === DroneModel);
    const version = metadata
      .filterColumns(DroneModel)
      .find((item) => item.propertyName === 'version');
    const status = metadata
      .filterColumns(DroneModel)
      .find((item) => item.propertyName === 'status');
    const unique = metadata
      .filterIndices(DroneModel)
      .find((item) => item.name === 'uq_drone_models_manufacturer_model_name_version');
    const activeIndex = metadata
      .filterIndices(DroneModel)
      .find((item) => item.name === 'idx_drone_models_status_archived_at');

    expect(table?.name).toBe('drone_models');
    expect(version?.options).toMatchObject({ type: 'int', unsigned: true });
    expect(status?.options).toMatchObject({
      default: DroneModelStatus.ACTIVE,
      enum: DroneModelStatus,
      type: 'enum',
    });
    expect(unique).toMatchObject({
      columns: ['manufacturer', 'modelName', 'version'],
      unique: true,
    });
    expect(activeIndex).toMatchObject({ columns: ['status', 'archivedAt'] });
  });

  it('defines owned user drones and batteries with restricted relations and archive fields', () => {
    const owner = metadata.filterRelations(UserDrone).find((item) => item.propertyName === 'owner');
    const droneModel = metadata
      .filterRelations(UserDrone)
      .find((item) => item.propertyName === 'droneModel');
    const batteryRelation = metadata
      .filterRelations(Battery)
      .find((item) => item.propertyName === 'userDrone');
    const healthPercent = metadata
      .filterColumns(Battery)
      .find((item) => item.propertyName === 'healthPercent');
    const activeBatteryIndex = metadata
      .filterIndices(Battery)
      .find((item) => item.name === 'idx_batteries_user_drone_status_archived_at');

    expect(Object.values(UserDroneStatus)).toEqual(['ACTIVE', 'ARCHIVED']);
    expect(Object.values(BatteryStatus)).toEqual(['ACTIVE', 'ARCHIVED']);
    expect(owner?.options).toMatchObject({ onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
    expect(droneModel?.options).toMatchObject({
      nullable: true,
      onDelete: 'RESTRICT',
      onUpdate: 'RESTRICT',
    });
    expect(batteryRelation?.options).toMatchObject({ onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
    expect(healthPercent?.options).toMatchObject({
      default: '100.00',
      precision: 5,
      scale: 2,
      type: 'decimal',
    });
    expect(activeBatteryIndex).toMatchObject({
      columns: ['userDroneId', 'status', 'archivedAt'],
    });
  });

  it('creates all drone tables, constraints, foreign keys, and indexes in the migration', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;

    await new CreateDroneDomainSchema1784520000000().up(queryRunner);

    const schema = queries.join('\n');

    expect(schema).toContain('CREATE TABLE `drone_models`');
    expect(schema).toContain('CREATE TABLE `user_drones`');
    expect(schema).toContain('CREATE TABLE `batteries`');
    expect(schema).toContain('uq_drone_models_manufacturer_model_name_version');
    expect(schema).toContain('fk_user_drones_owner_id');
    expect(schema).toContain('fk_user_drones_drone_model_id');
    expect(schema).toContain('fk_batteries_user_drone_id');
    expect(schema).toContain('chk_batteries_health_percent');
    expect(schema).toContain('ENGINE=InnoDB');
    expect(schema).toContain('utf8mb4_0900_ai_ci');
  });

  it('requires exactly one complete user drone configuration and consistent archive state', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;

    await new StrengthenUserDroneConfigurationConstraints1784521000000().up(queryRunner);

    const schema = queries.join('\n');

    expect(schema).toContain('DROP CHECK `chk_user_drones_model_or_custom`');
    expect(schema).toContain('chk_user_drones_standard_or_custom');
    expect(schema).toContain('`is_custom_configuration` = TRUE AND `drone_model_id` IS NULL');
    expect(schema).toContain('`is_custom_configuration` = FALSE AND `drone_model_id` IS NOT NULL');
    expect(schema).toContain('chk_user_drones_archive_state');
  });

  it('enforces battery archive consistency and supports active-list access patterns', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;

    await new StrengthenBatteryLifecycleConstraints1784522000000().up(queryRunner);

    const schema = queries.join('\n');

    expect(schema).toContain('chk_batteries_archive_state');
    expect(schema).toContain("`status` = 'ACTIVE' AND `archived_at` IS NULL");
    expect(schema).toContain("`status` = 'ARCHIVED' AND `archived_at` IS NOT NULL");
    expect(schema).toContain('idx_batteries_user_drone_status_archived_at');
  });
});
