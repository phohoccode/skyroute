import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import dataSource from '../src/database/data-source';
import {
  WAYPOINT_GEOMETRY_FROM_WKT_SQL,
  toWaypointPointWkt,
} from '../src/modules/flight-plans/waypoint-location';

type InsertResult = Readonly<{ insertId: number | string }>;
type RecordValue = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null;
}

function getInsertId(result: unknown): string {
  if (!isRecord(result) || !('insertId' in result)) {
    throw new Error('Expected an insert result with an id');
  }

  const insertId = (result as InsertResult).insertId;
  if (typeof insertId !== 'number' && typeof insertId !== 'string') {
    throw new Error('Expected a numeric insert id');
  }

  return String(insertId);
}

function getRows(result: unknown): readonly RecordValue[] {
  if (!Array.isArray(result) || !result.every(isRecord)) {
    throw new Error('Expected a result set');
  }

  return result;
}

function getNumber(row: RecordValue, field: string): number {
  const value = row[field];
  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(number)) {
    throw new Error(`Expected numeric ${field}`);
  }

  return number;
}

async function insert(query: string, parameters: readonly unknown[]): Promise<string> {
  return getInsertId((await dataSource.query(query, parameters)) as unknown);
}

async function run(): Promise<void> {
  const suffix = randomUUID().replaceAll('-', '');
  const email = `m3-verify-${suffix}@example.test`;
  let userId: string | undefined;
  let droneModelId: string | undefined;
  let userDroneId: string | undefined;
  let batteryId: string | undefined;
  const planIds: string[] = [];

  try {
    await dataSource.initialize();

    const tableRows = getRows(
      (await dataSource.query('SHOW TABLE STATUS WHERE `Name` IN (?, ?)', [
        'flight_plans',
        'waypoints',
      ])) as unknown,
    );
    assert.equal(tableRows.length, 2);
    for (const table of tableRows) {
      assert.equal(table.Engine, 'InnoDB');
    }

    userId = await insert(
      'INSERT INTO `users` (`email`, `password_hash`, `display_name`) VALUES (?, ?, ?)',
      [email, 'm3-verifier-not-a-real-password', 'M3 verifier'],
    );
    droneModelId = await insert(
      `INSERT INTO \`drone_models\`
        (\`manufacturer\`, \`model_name\`, \`weight_kg\`, \`cruise_speed_mps\`, \`max_speed_mps\`, \`max_wind_speed_mps\`, \`nominal_flight_minutes\`, \`version\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['M3 verifier', `Model ${suffix.slice(0, 12)}`, 1, 10, 15, 10, 20, 1],
    );
    userDroneId = await insert(
      `INSERT INTO \`user_drones\`
        (\`owner_id\`, \`drone_model_id\`, \`display_name\`, \`is_custom_configuration\`)
       VALUES (?, ?, ?, FALSE)`,
      [userId, droneModelId, 'M3 verifier drone'],
    );
    batteryId = await insert(
      'INSERT INTO `batteries` (`user_drone_id`, `name`, `capacity`) VALUES (?, ?, ?)',
      [userDroneId, 'M3 verifier battery', 5000],
    );

    const createPlan = async (name: string): Promise<string> => {
      const planId = await insert(
        `INSERT INTO \`flight_plans\`
          (\`owner_id\`, \`user_drone_id\`, \`battery_id\`, \`name\`, \`scheduled_at\`, \`reserve_percent\`)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, userDroneId, batteryId, name, '2030-01-01 00:00:00.000', 20],
      );
      planIds.push(planId);
      return planId;
    };

    const planId = await createPlan('M3 verifier primary plan');
    const point = toWaypointPointWkt({ latitude: 10.762622, longitude: 106.660172 });
    await dataSource.query(
      `INSERT INTO \`waypoints\`
        (\`flight_plan_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
       VALUES (?, ?, ${WAYPOINT_GEOMETRY_FROM_WKT_SQL}, ?, ?, ?, ?)`,
      [planId, 0, point, 30, 10, 0, 'HOME'],
    );

    const coordinateRows = getRows(
      (await dataSource.query(
        `SELECT ST_AsText(\`geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`,
                ST_SRID(\`geometry\`) AS \`srid\`
           FROM \`waypoints\`
          WHERE \`flight_plan_id\` = ? AND \`order\` = ?`,
        [planId, 0],
      )) as unknown,
    );
    assert.equal(coordinateRows.length, 1);
    const coordinate = coordinateRows[0];
    assert.equal(coordinate.geometry_wkt, point);
    assert.equal(getNumber(coordinate, 'srid'), 4326);

    await assert.rejects(
      dataSource.query(
        `INSERT INTO \`waypoints\`
          (\`flight_plan_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
         VALUES (?, ?, ST_GeomFromText('POINT(106.660172 10.762622)', 0), ?, ?, ?, ?)`,
        [planId, 1, 30, 10, 0, 'WAYPOINT'],
      ),
    );
    await assert.rejects(
      dataSource.query(
        `INSERT INTO \`waypoints\`
          (\`flight_plan_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
         VALUES (?, ?, NULL, ?, ?, ?, ?)`,
        [planId, 1, 30, 10, 0, 'WAYPOINT'],
      ),
    );
    await assert.rejects(
      dataSource.query(
        `INSERT INTO \`waypoints\`
          (\`flight_plan_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
         VALUES (?, ?, ${WAYPOINT_GEOMETRY_FROM_WKT_SQL}, ?, ?, ?, ?)`,
        [planId, 0, point, 30, 10, 0, 'WAYPOINT'],
      ),
    );

    const secondPlanId = await createPlan('M3 verifier second plan');
    await dataSource.query(
      `INSERT INTO \`waypoints\`
        (\`flight_plan_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
       VALUES (?, ?, ${WAYPOINT_GEOMETRY_FROM_WKT_SQL}, ?, ?, ?, ?)`,
      [secondPlanId, 0, point, 30, 10, 0, 'HOME'],
    );

    await assert.rejects(
      dataSource.query(
        `INSERT INTO \`flight_plans\`
          (\`owner_id\`, \`user_drone_id\`, \`battery_id\`, \`name\`, \`scheduled_at\`, \`reserve_percent\`)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          '18446744073709551614',
          userDroneId,
          batteryId,
          'Invalid owner',
          '2030-01-01 00:00:00.000',
          20,
        ],
      ),
    );
    await assert.rejects(dataSource.query('DELETE FROM `flight_plans` WHERE `id` = ?', [planId]));
    await assert.rejects(dataSource.query('DELETE FROM `batteries` WHERE `id` = ?', [batteryId]));
    await assert.rejects(
      dataSource.query('DELETE FROM `user_drones` WHERE `id` = ?', [userDroneId]),
    );
    await assert.rejects(dataSource.query('DELETE FROM `users` WHERE `id` = ?', [userId]));
  } finally {
    if (dataSource.isInitialized) {
      for (const planId of planIds) {
        await dataSource.query('DELETE FROM `waypoints` WHERE `flight_plan_id` = ?', [planId]);
      }
      for (const planId of planIds) {
        await dataSource.query('DELETE FROM `flight_plans` WHERE `id` = ?', [planId]);
      }
      if (batteryId !== undefined) {
        await dataSource.query('DELETE FROM `batteries` WHERE `id` = ?', [batteryId]);
      }
      if (userDroneId !== undefined) {
        await dataSource.query('DELETE FROM `user_drones` WHERE `id` = ?', [userDroneId]);
      }
      if (droneModelId !== undefined) {
        await dataSource.query('DELETE FROM `drone_models` WHERE `id` = ?', [droneModelId]);
      }
      if (userId !== undefined) {
        await dataSource.query('DELETE FROM `users` WHERE `id` = ?', [userId]);
      }
      await dataSource.destroy();
    }
  }
}

void run()
  .then(() => process.stdout.write('M3 Flight Plan schema verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
