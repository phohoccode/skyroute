import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';

type MysqlError = Readonly<{
  code?: string;
}>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function isMysqlError(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && (error as MysqlError).code === code;
}

async function expectMysqlError(
  operation: () => Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  try {
    await operation();
  } catch (error) {
    assert.equal(isMysqlError(error, expectedCode), true);
    return;
  }

  assert.fail(`Expected MySQL error ${expectedCode}`);
}

async function expectMysqlFailure(operation: () => Promise<unknown>): Promise<void> {
  try {
    await operation();
  } catch {
    return;
  }

  assert.fail('Expected MySQL operation to fail');
}

async function tableExists(dataSource: DataSource, tableName: string): Promise<boolean> {
  const rows = await dataSource.query<ReadonlyArray<Readonly<Record<string, string>>>>(
    'SHOW TABLES LIKE ?',
    [tableName],
  );

  return rows.length > 0;
}

async function verify(): Promise<void> {
  const temporaryDatabase = `skyroute_m11_${process.pid}_${Date.now()}`;
  assert.match(temporaryDatabase, /^skyroute_m11_\d+_\d+$/);

  const baseOptions = createDatabaseOptions(process.env);
  const administrationConnection = await createConnection({
    host: baseOptions.host,
    port: baseOptions.port,
    user: baseOptions.username,
    password: baseOptions.password,
  });
  let dataSource: DataSource | undefined;
  let databaseCreated = false;

  try {
    await administrationConnection.query(
      `CREATE DATABASE \`${temporaryDatabase}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    databaseCreated = true;

    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: temporaryDatabase }),
    );
    await dataSource.initialize();

    const migrationNames = dataSource.migrations.map((migration) => migration.name);
    assert.equal(migrationNames.includes('InitializeDatabase1784433873125'), true);
    assert.equal(migrationNames.includes('CreateIdentitySchema1784440450287'), true);
    assert.equal(await dataSource.showMigrations(), true);

    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    assert.equal(
      dataSource.entityMetadatas.some((entity) => entity.name === 'User'),
      true,
    );
    assert.equal(
      dataSource.entityMetadatas.some((entity) => entity.name === 'RefreshTokenSession'),
      true,
    );

    const emailCollation = await dataSource.query<
      ReadonlyArray<Readonly<{ COLLATION_NAME: string }>>
    >(
      `
        SELECT \`COLLATION_NAME\`
        FROM \`information_schema\`.\`COLUMNS\`
        WHERE \`TABLE_SCHEMA\` = DATABASE()
          AND \`TABLE_NAME\` = 'users'
          AND \`COLUMN_NAME\` = 'email'
      `,
    );
    assert.equal(emailCollation.at(0)?.COLLATION_NAME, 'utf8mb4_0900_ai_ci');

    await dataSource.query(
      `
        INSERT INTO \`users\` (\`email\`, \`password_hash\`, \`display_name\`, \`role\`, \`status\`)
        VALUES (?, ?, ?, ?, ?)
      `,
      ['User@Example.com', 'm1.1-password-hash', 'Schema Verification', 'USER', 'ACTIVE'],
    );

    await expectMysqlError(
      () =>
        dataSource!.query(
          `
            INSERT INTO \`users\` (\`email\`, \`password_hash\`, \`display_name\`, \`role\`, \`status\`)
            VALUES (?, ?, ?, ?, ?)
          `,
          ['User@Example.com', 'm1.1-duplicate-password-hash', 'Duplicate Email', 'USER', 'ACTIVE'],
        ),
      'ER_DUP_ENTRY',
    );
    await expectMysqlError(
      () =>
        dataSource!.query(
          `
            INSERT INTO \`users\` (\`email\`, \`password_hash\`, \`display_name\`, \`role\`, \`status\`)
            VALUES (?, ?, ?, ?, ?)
          `,
          ['user@example.com', 'm1.1-case-password-hash', 'Case Duplicate', 'USER', 'ACTIVE'],
        ),
      'ER_DUP_ENTRY',
    );

    await expectMysqlFailure(() =>
      dataSource!.query(
        `
          INSERT INTO \`users\` (\`email\`, \`password_hash\`, \`display_name\`, \`role\`, \`status\`)
          VALUES (?, ?, ?, ?, ?)
        `,
        ['invalid-role@example.com', 'm1.1-invalid-role-hash', 'Invalid Role', 'GUEST', 'ACTIVE'],
      ),
    );
    await expectMysqlFailure(() =>
      dataSource!.query(
        `
          INSERT INTO \`users\` (\`email\`, \`password_hash\`, \`display_name\`, \`role\`, \`status\`)
          VALUES (?, ?, ?, ?, ?)
        `,
        [
          'invalid-status@example.com',
          'm1.1-invalid-status-hash',
          'Invalid Status',
          'USER',
          'SUSPENDED',
        ],
      ),
    );

    const users = await dataSource.query<ReadonlyArray<Readonly<{ id: string }>>>(
      'SELECT \`id\` FROM \`users\` WHERE \`email\` = ?',
      ['User@Example.com'],
    );
    const user = users.at(0);
    assert.ok(user);

    await dataSource.query(
      `
        INSERT INTO \`refresh_token_sessions\` (\`user_id\`, \`token_hash\`, \`expires_at\`)
        VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 1 DAY))
      `,
      [user.id, 'm1.1-refresh-token-hash'],
    );
    await expectMysqlError(
      () =>
        dataSource!.query(
          `
            INSERT INTO \`refresh_token_sessions\` (\`user_id\`, \`token_hash\`, \`expires_at\`)
            VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 1 DAY))
          `,
          [user.id, 'm1.1-refresh-token-hash'],
        ),
      'ER_DUP_ENTRY',
    );
    await expectMysqlError(
      () =>
        dataSource!.query(
          `
            INSERT INTO \`refresh_token_sessions\` (\`user_id\`, \`token_hash\`, \`expires_at\`)
            VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 1 DAY))
          `,
          ['999999999', 'm1.1-invalid-user-token-hash'],
        ),
      'ER_NO_REFERENCED_ROW_2',
    );

    await dataSource.undoLastMigration();
    assert.equal(await tableExists(dataSource, 'refresh_token_sessions'), false);
    assert.equal(await tableExists(dataSource, 'users'), false);
    assert.equal(await dataSource.showMigrations(), true);

    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    const repeatedRun = await dataSource.runMigrations();
    assert.equal(repeatedRun.length, 0);
  } finally {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }

    if (databaseCreated) {
      await administrationConnection.query(`DROP DATABASE \`${temporaryDatabase}\``);
    }

    await administrationConnection.end();
  }
}

verify()
  .then(() => {
    process.stdout.write('M1.1 MySQL schema verification passed.\n');
  })
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
