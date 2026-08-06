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
  execute(sql: string, values: readonly unknown[]): Promise<unknown>;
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

type DotenvModule = Readonly<{
  config(options: Readonly<{ override: boolean; path: string; quiet: boolean }>): void;
}>;

const apiBaseUrl = process.env.SKYROUTE_DRONE_E2E_API_URL ?? 'http://localhost:3001';
const webBaseUrl = process.env.SKYROUTE_DRONE_E2E_WEB_URL ?? 'http://localhost:3000';
const apiOrigin = new URL(apiBaseUrl).origin;
const apiRequire = createRequire(resolve(process.cwd(), '../api/package.json'));
const fixture = {
  batteryIds: [] as string[],
  droneIds: [] as string[],
  userId: null as string | null,
};

async function expectJson<T>(response: Awaited<ReturnType<APIRequestContext['post']>>): Promise<T> {
  expect(response.ok(), `API request failed with HTTP ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

async function createFixture(api: APIRequestContext): Promise<AuthenticationResponse> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const email = `skyroute-drone-qa-${suffix}@example.invalid`;
  const password = `DroneRuntime-${suffix}-Pass!`;
  const user = await expectJson<CreatedResource>(
    await api.post('/auth/register', {
      data: { displayName: 'Drone runtime QA', email, password },
    }),
  );
  fixture.userId = user.id;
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
        displayName: 'Drone fixture ban đầu',
      },
      headers,
    }),
  );
  fixture.droneIds.push(drone.id);
  const battery = await expectJson<CreatedResource>(
    await api.post(`/drones/${drone.id}/batteries`, {
      data: { capacityMilliampHours: 4800, healthPercent: 92, name: 'Pin fixture ban đầu' },
      headers,
    }),
  );
  fixture.batteryIds.push(battery.id);
  return authentication;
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
    for (const batteryId of fixture.batteryIds) {
      await connection.execute('DELETE FROM batteries WHERE id = ?', [batteryId]);
    }
    for (const droneId of fixture.droneIds) {
      await connection.execute('DELETE FROM user_drones WHERE id = ? AND owner_id = ?', [
        droneId,
        fixture.userId,
      ]);
    }
    await connection.execute('DELETE FROM refresh_token_sessions WHERE user_id = ?', [
      fixture.userId,
    ]);
    await connection.execute(
      "DELETE FROM users WHERE id = ? AND email LIKE 'skyroute-drone-qa-%@example.invalid'",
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

test.describe('drone management runtime', () => {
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

  test('keeps query, selection, form, archive, responsive, and keyboard behavior stable', async ({
    context,
  }) => {
    const page = await context.newPage();
    const runtimeErrors: string[] = [];
    const requestCounts = { batteries: 0, drones: 0, models: 0 };
    page.on('console', (message) => {
      const text = message.text();
      if (
        message.type() === 'error' &&
        !text.startsWith('eval() is not supported in this environment') &&
        !text.startsWith('Failed to load resource:')
      ) {
        runtimeErrors.push(`console: ${text}`);
      }
    });
    page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
    page.on('requestfailed', (request) => {
      runtimeErrors.push(`network: ${request.method()} ${request.url()}`);
    });
    page.on('response', (response) => {
      if (response.status() < 400) return;
      const request = response.request();
      const url = new URL(response.url());
      const isExpectedSaveFailure =
        request.method() === 'PATCH' &&
        url.origin === apiOrigin &&
        /^\/drones\/\d+$/.test(url.pathname) &&
        response.status() === 500;
      if (!isExpectedSaveFailure) {
        runtimeErrors.push(`http: ${response.status()} ${request.method()} ${response.url()}`);
      }
    });
    page.on('request', (request) => {
      const url = new URL(request.url());
      const path = url.pathname;
      if (request.method() !== 'GET' || url.origin !== apiOrigin) return;
      if (path === '/batteries') requestCounts.batteries += 1;
      if (path === '/drones') requestCounts.drones += 1;
      if (path === '/drone-models') requestCounts.models += 1;
    });
    await setSession(page, authentication);
    await page.goto(`${webBaseUrl}/drones`);

    await expect(
      page.getByRole('heading', { level: 2, name: 'Drone fixture ban đầu' }),
    ).toBeVisible();
    await expect(page.getByText('Pin fixture ban đầu')).toBeVisible();
    expect(requestCounts).toEqual({ batteries: 1, drones: 1, models: 1 });

    const addDrone = page.getByRole('button', { name: 'Thêm drone' }).first();
    await addDrone.focus();
    await addDrone.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Thêm drone' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(addDrone).toBeFocused();

    await addDrone.click();
    await page.getByRole('button', { name: 'Cấu hình tùy chỉnh' }).click();
    await page.getByLabel('Tên drone').fill('Drone tạo từ trình duyệt');
    await page.getByLabel('Khối lượng (kg)').fill('1.3');
    await page.getByLabel('Tốc độ hành trình (m/s)').fill('12');
    await page.getByLabel('Tốc độ tối đa (m/s)').fill('20');
    await page.getByLabel('Tốc độ gió tối đa (m/s)').fill('10');
    await page.getByLabel('Thời gian bay danh định (phút)').fill('36');
    const createDroneResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === '/drones',
    );
    await page.getByRole('button', { name: 'Thêm drone' }).last().click();
    const createdDrone = (await (await createDroneResponse).json()) as CreatedResource;
    fixture.droneIds.push(createdDrone.id);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Drone tạo từ trình duyệt' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Chỉnh sửa Drone tạo từ trình duyệt' }).click();
    await page.getByLabel('Tên drone').fill('Bản nháp vẫn còn');
    await page.route(`**/drones/${createdDrone.id}`, async (route) => {
      if (route.request().method() === 'PATCH') {
        await route.fulfill({
          body: JSON.stringify({ error: { code: 'SERVER_ERROR', message: 'hidden' } }),
          contentType: 'application/json',
          status: 500,
        });
        return;
      }
      await route.continue();
    });
    await page.getByRole('button', { name: 'Lưu drone' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Chỉnh sửa Drone tạo từ trình duyệt' }),
    ).toBeVisible();
    await expect(page.getByLabel('Tên drone')).toHaveValue('Bản nháp vẫn còn');
    await expect(page.getByText('Dịch vụ tạm thời không khả dụng.')).toBeVisible();
    await page.unroute(`**/drones/${createdDrone.id}`);

    await page.getByLabel('Tên drone').fill('Drone đã chỉnh sửa');
    await page.getByRole('button', { name: 'Lưu drone' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Drone đã chỉnh sửa' })).toBeVisible();

    await page.getByRole('button', { name: 'Thêm pin' }).click();
    await page.getByLabel('Tên/Nhãn pin').fill('Pin tạo từ trình duyệt');
    await page.getByLabel('Dung lượng pin (mAh)').fill('5200');
    await page.getByLabel('Tình trạng pin (%)').fill('88');
    await page.getByLabel('Số chu kỳ sạc (không bắt buộc)').fill('24');
    const createBatteryResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/drones/${createdDrone.id}/batteries`,
    );
    await page.getByRole('button', { name: 'Thêm pin' }).last().click();
    const createdBattery = (await (await createBatteryResponse).json()) as CreatedResource;
    fixture.batteryIds.push(createdBattery.id);
    await expect(page.getByText('Pin tạo từ trình duyệt')).toBeVisible();

    await page.getByRole('button', { name: 'Chỉnh sửa Pin tạo từ trình duyệt' }).click();
    await page.getByLabel('Tên/Nhãn pin').fill('Pin đã chỉnh sửa');
    await page.getByRole('button', { name: 'Lưu pin' }).click();
    await expect(page.getByText('Pin đã chỉnh sửa')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('heading', { level: 1, name: 'Drone và pin' })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    await expect(page.getByRole('heading', { level: 2, name: 'Drone đã chỉnh sửa' })).toBeVisible();
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });

    await page.getByRole('button', { name: 'Lưu trữ Pin đã chỉnh sửa' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Lưu trữ Pin đã chỉnh sửa?');
    await page.getByRole('button', { name: 'Lưu trữ pin' }).click();
    await expect(page.getByText('Pin đã chỉnh sửa')).toHaveCount(0);

    await page.getByRole('button', { name: 'Lưu trữ Drone đã chỉnh sửa' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Lưu trữ Drone đã chỉnh sửa?');
    await page.getByRole('button', { name: 'Lưu trữ drone' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Drone fixture ban đầu' }),
    ).toBeVisible();
    await expect(page.getByText('Pin fixture ban đầu')).toBeVisible();
    expect(runtimeErrors).toEqual([]);
  });
});
