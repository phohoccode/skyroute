import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

type AuthenticationResponse = Readonly<{
  accessToken: string;
  refreshToken: string;
  user: Readonly<{ id: string }>;
}>;

type CreatedResource = Readonly<{ id: string }>;

type SqlConnection = Readonly<{
  end(): Promise<void>;
  execute(sql: string, values?: readonly unknown[]): Promise<unknown>;
}>;

type MysqlModule = Readonly<{
  createConnection(options: {
    database: string;
    host: string;
    password: string;
    port: number;
    user: string;
  }): Promise<SqlConnection>;
}>;

type BcryptModule = Readonly<{
  hash(value: string, rounds: number): Promise<string>;
}>;

type InsertResult = Readonly<{
  insertId: number | string;
}>;

type DotenvModule = Readonly<{
  config(options: Readonly<{ override: boolean; path: string; quiet: boolean }>): void;
}>;

type SourceFileRow = Readonly<{
  quarantine_object_key: string | null;
  rejected_object_key: string | null;
  storage_bucket: string;
  trusted_object_key: string | null;
}>;

type S3ClientLike = Readonly<{
  destroy(): void;
  send(command: unknown): Promise<unknown>;
}>;

type S3Module = Readonly<{
  DeleteObjectCommand: new (input: Readonly<{ Bucket: string; Key: string }>) => unknown;
  S3Client: new (options: Readonly<Record<string, unknown>>) => S3ClientLike;
}>;

const apiBaseUrl = process.env.SKYROUTE_FLIGHT_LOG_E2E_API_URL ?? 'http://localhost:3001';
const webBaseUrl = process.env.SKYROUTE_FLIGHT_LOG_E2E_WEB_URL ?? 'http://localhost:3000';
const apiOrigin = new URL(apiBaseUrl).origin;
const apiRequire = createRequire(resolve(process.cwd(), '../api/package.json'));
const fixture = {
  batteryId: null as string | null,
  droneId: null as string | null,
  flightLogIds: [] as string[],
  planId: null as string | null,
  userId: null as string | null,
};

async function expectJson<T>(response: Awaited<ReturnType<APIRequestContext['post']>>): Promise<T> {
  expect(response.ok(), `API request failed with HTTP ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

async function createFixture(api: APIRequestContext): Promise<AuthenticationResponse> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const email = `skyroute-flight-log-qa-${suffix}@example.invalid`;
  const password = `FlightLogRuntime-${suffix}-Pass!`;
  const dotenv = apiRequire('dotenv') as DotenvModule;
  dotenv.config({ path: resolve(process.cwd(), '../api/.env'), override: false, quiet: true });
  const bcrypt = apiRequire('bcryptjs') as BcryptModule;
  const mysql = apiRequire('mysql2/promise') as MysqlModule;
  const connection = await mysql.createConnection({
    database: process.env.DB_DATABASE ?? 'skyroute_db',
    host: process.env.DB_HOST ?? 'localhost',
    password: process.env.DB_PASSWORD ?? '',
    port: Number(process.env.DB_PORT ?? '3306'),
    user: process.env.DB_USERNAME ?? 'root',
  });
  try {
    const passwordHash = await bcrypt.hash(
      password,
      Number(process.env.PASSWORD_HASH_ROUNDS ?? '12'),
    );
    const result = (await connection.execute(
      `INSERT INTO users
        (email, password_hash, display_name, role, status, archived_at, last_login_at, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, 'USER', 'ACTIVE', NULL, NULL, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), NULL)`,
      [email, passwordHash, 'Flight Log runtime QA'],
    )) as readonly [InsertResult, unknown];
    fixture.userId = String(result[0].insertId);
  } finally {
    await connection.end();
  }
  const authentication = await expectJson<AuthenticationResponse>(
    await api.post('/auth/login', { data: { email, password } }),
  );
  const headers = { Authorization: `Bearer ${authentication.accessToken}` };
  const drone = await expectJson<CreatedResource>(
    await api.post('/drones', {
      data: {
        customSpecs: {
          cruiseSpeedMps: 11,
          maxSpeedMps: 19,
          maxWindSpeedMps: 9,
          nominalFlightMinutes: 32,
          weightKg: 1.1,
        },
        displayName: 'Flight Log runtime drone',
      },
      headers,
    }),
  );
  fixture.droneId = drone.id;
  const battery = await expectJson<CreatedResource>(
    await api.post(`/drones/${drone.id}/batteries`, {
      data: { capacityMilliampHours: 4800, healthPercent: 92, name: 'Flight Log runtime pin' },
      headers,
    }),
  );
  fixture.batteryId = battery.id;
  const plan = await expectJson<CreatedResource>(
    await api.post('/flight-plans', {
      data: {
        batteryId: battery.id,
        name: 'Flight Log runtime plan',
        reservePercent: 20,
        scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
        userDroneId: drone.id,
      },
      headers,
    }),
  );
  fixture.planId = plan.id;
  return authentication;
}

async function cleanupObjects(rows: readonly SourceFileRow[]): Promise<void> {
  if (rows.length === 0) return;
  const s3 = apiRequire('@aws-sdk/client-s3') as S3Module;
  const client = new s3.S3Client({
    credentials: {
      accessKeyId: process.env.OBJECT_STORAGE_ACCESS_KEY ?? 'skyroute-local',
      secretAccessKey: process.env.OBJECT_STORAGE_SECRET_KEY ?? 'skyroute-local-change-me',
    },
    endpoint: process.env.OBJECT_STORAGE_ENDPOINT ?? 'http://localhost:9000',
    forcePathStyle: (process.env.OBJECT_STORAGE_FORCE_PATH_STYLE ?? 'true') === 'true',
    region: process.env.OBJECT_STORAGE_REGION ?? 'us-east-1',
  });
  try {
    for (const row of rows) {
      for (const key of [
        row.quarantine_object_key,
        row.trusted_object_key,
        row.rejected_object_key,
      ]) {
        if (key !== null) {
          await client.send(new s3.DeleteObjectCommand({ Bucket: row.storage_bucket, Key: key }));
        }
      }
    }
  } finally {
    client.destroy();
  }
}

async function cleanupFixture(): Promise<void> {
  if (fixture.userId === null) return;
  const dotenv = apiRequire('dotenv') as DotenvModule;
  dotenv.config({ path: resolve(process.cwd(), '../api/.env'), override: false, quiet: true });
  const mysql = apiRequire('mysql2/promise') as MysqlModule;
  const connection = await mysql.createConnection({
    database: process.env.DB_DATABASE ?? 'skyroute_db',
    host: process.env.DB_HOST ?? 'localhost',
    password: process.env.DB_PASSWORD ?? '',
    port: Number(process.env.DB_PORT ?? '3306'),
    user: process.env.DB_USERNAME ?? 'root',
  });
  try {
    const result = (await connection.execute(
      'SELECT storage_bucket, quarantine_object_key, trusted_object_key, rejected_object_key FROM flight_log_source_files WHERE owner_id = ?',
      [fixture.userId],
    )) as readonly [readonly SourceFileRow[], unknown];
    await cleanupObjects(result[0]);
    for (const flightLogId of fixture.flightLogIds) {
      await connection.execute('DELETE FROM flight_log_security_events WHERE flight_log_id = ?', [
        flightLogId,
      ]);
      await connection.execute('DELETE FROM prediction_metrics WHERE flight_log_id = ?', [
        flightLogId,
      ]);
      await connection.execute('DELETE FROM flight_log_samples WHERE flight_log_id = ?', [
        flightLogId,
      ]);
      await connection.execute('DELETE FROM flight_log_processing_runs WHERE flight_log_id = ?', [
        flightLogId,
      ]);
      await connection.execute('DELETE FROM flight_log_source_files WHERE flight_log_id = ?', [
        flightLogId,
      ]);
      await connection.execute('DELETE FROM flight_logs WHERE id = ? AND owner_id = ?', [
        flightLogId,
        fixture.userId,
      ]);
    }
    if (fixture.planId !== null) {
      await connection.execute('DELETE FROM flight_plans WHERE id = ? AND owner_id = ?', [
        fixture.planId,
        fixture.userId,
      ]);
    }
    if (fixture.batteryId !== null) {
      await connection.execute('DELETE FROM batteries WHERE id = ?', [fixture.batteryId]);
    }
    if (fixture.droneId !== null) {
      await connection.execute('DELETE FROM user_drones WHERE id = ? AND owner_id = ?', [
        fixture.droneId,
        fixture.userId,
      ]);
    }
    await connection.execute('DELETE FROM refresh_token_sessions WHERE user_id = ?', [
      fixture.userId,
    ]);
    await connection.execute(
      "DELETE FROM users WHERE id = ? AND email LIKE 'skyroute-flight-log-qa-%@example.invalid'",
      [fixture.userId],
    );
  } finally {
    await connection.end();
  }
}

async function setSession(page: Page, authentication: AuthenticationResponse): Promise<void> {
  await page.addInitScript((tokens: Readonly<{ accessToken: string; refreshToken: string }>) => {
    window.sessionStorage.setItem('skyroute.access-token', tokens.accessToken);
    window.sessionStorage.setItem('skyroute.refresh-token', tokens.refreshToken);
  }, authentication);
}

function observeRuntime(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      !message.text().startsWith('Failed to load resource:') &&
      !message.text().startsWith('eval() is not supported in this environment')
    ) {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') {
      errors.push(`network: ${request.method()} ${request.url()}`);
    }
  });
  return errors;
}

test.describe('Flight Log runtime', () => {
  let api: APIRequestContext;
  let authentication: AuthenticationResponse;

  test.beforeAll(async () => {
    api = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
    authentication = await createFixture(api);
  });

  test.afterAll(async () => {
    await api.dispose();
    await cleanupFixture();
  });

  test('keeps manual create, detail actions, responsive layout, and terminal polling stable', async ({
    context,
  }) => {
    const page = await context.newPage();
    const runtimeErrors = observeRuntime(page);
    let detailRequests = 0;
    page.on('request', (request) => {
      if (
        request.method() === 'GET' &&
        request.url().startsWith(`${apiOrigin}/flight-logs/`) &&
        !request.url().includes('/csv-')
      ) {
        detailRequests += 1;
      }
    });
    await setSession(page, authentication);
    await page.goto(`${webBaseUrl}/flight-logs`);
    await expect(page.getByRole('heading', { level: 1, name: 'Nhật ký chuyến bay' })).toBeVisible();

    const manualTrigger = page.getByRole('button', { name: 'Thêm nhật ký thủ công' });
    await manualTrigger.focus();
    await manualTrigger.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Thêm nhật ký chuyến bay thủ công' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Hủy' }).click();
    await expect(manualTrigger).toBeFocused();

    await manualTrigger.click();
    await page.getByLabel('Kế hoạch bay').selectOption(fixture.planId ?? '');
    await page.getByLabel('Tiêu đề').fill('Nhật ký runtime thủ công');
    await page.getByLabel('Bắt đầu lúc').fill('2026-08-05T09:00');
    await page.getByLabel('Kết thúc lúc').fill('2026-08-05T09:12');
    await page.getByLabel('Quãng đường thực tế (mét)').fill('1350');
    await page.getByLabel('Pin lúc bắt đầu (%)').fill('96');
    await page.getByLabel('Pin lúc kết thúc (%)').fill('71');
    const createResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/flight-logs',
    );
    await page.getByRole('button', { name: 'Tạo nhật ký thủ công' }).click();
    const created = (await (await createResponse).json()) as CreatedResource;
    fixture.flightLogIds.push(created.id);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nhật ký runtime thủ công' }),
    ).toBeVisible();
    const initialDetailRequests = detailRequests;
    await page.waitForTimeout(3_500);
    expect(detailRequests).toBe(initialDetailRequests);
    await expect(page.getByText('Chưa có kết quả dự đoán để so sánh')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();

    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    await expect(page.getByRole('heading', { level: 2, name: 'Dự đoán và thực tế' })).toBeVisible();
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });

    await page.getByRole('button', { name: 'Đánh dấu không hợp lệ' }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Đánh dấu không hợp lệ' })
      .click();
    await expect(page.getByText('Chất lượng: Không hợp lệ')).toBeVisible();
    const terminalDetailRequests = detailRequests;
    await page.waitForTimeout(3_500);
    expect(detailRequests).toBe(terminalDetailRequests);
    expect(runtimeErrors).toEqual([]);
  });

  test('uploads CSV through quarantine and stops polling after processing is terminal', async ({
    context,
  }) => {
    const page = await context.newPage();
    const runtimeErrors = observeRuntime(page);
    let detailRequests = 0;
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === 'GET' && /^\/flight-logs\/\d+$/.test(path)) detailRequests += 1;
    });
    await setSession(page, authentication);
    await page.goto(`${webBaseUrl}/flight-logs?upload=1`);
    await page.getByLabel('Kế hoạch bay').selectOption(fixture.planId ?? '');
    await page.getByLabel('Chọn tệp CSV').setInputFiles({
      buffer: Buffer.from(
        [
          'timestamp,latitude,longitude,altitude_m,battery_percent',
          '2026-08-05T09:00:00Z,10.7769,106.7009,30,96',
          '2026-08-05T09:01:00Z,10.7771,106.7011,31,94',
        ].join('\n'),
      ),
      mimeType: 'text/csv',
      name: 'flight-log-runtime.csv',
    });
    await page.getByRole('button', { name: 'Xem lại thông tin nhập' }).click();
    const uploadResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/flight-logs/upload',
    );
    await page.getByRole('button', { name: 'Tạo nhật ký và bắt đầu xử lý' }).click();
    const uploaded = (await (await uploadResponse).json()) as Readonly<{ flightLogId: string }>;
    fixture.flightLogIds.push(uploaded.flightLogId);

    await expect(page.getByRole('heading', { level: 2, name: 'Quét bảo mật' })).toBeVisible();
    await expect(page.getByText('Không phát hiện mã độc')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Xử lý: Hoàn thành')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Chưa có kết quả dự đoán để so sánh')).toBeVisible();
    expect(detailRequests).toBeGreaterThan(1);
    const terminalDetailRequests = detailRequests;
    await page.waitForTimeout(3_500);
    expect(detailRequests).toBe(terminalDetailRequests);
    expect(runtimeErrors).toEqual([]);
  });
});
