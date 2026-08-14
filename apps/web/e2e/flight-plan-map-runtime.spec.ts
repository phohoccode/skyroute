import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';

import type {
  MapDebugEvent,
  MapDebugMode,
} from '../src/features/flight-plans/components/route-map-debug';

type AuthenticationResponse = Readonly<{
  accessToken: string;
  refreshToken: string;
  user: Readonly<{ id: string }>;
}>;

type CreatedResource = Readonly<{ id: string }>;

type FixtureIds = {
  batteryId: string | null;
  droneId: string | null;
  planId: string | null;
  userId: string | null;
};

type DebugCounters = Readonly<Record<string, number>>;

type DebugSnapshot = Readonly<{
  canvasConnected: boolean;
  counters: DebugCounters;
  events: readonly MapDebugEvent[];
  mode: string;
  runtimeErrors: readonly string[];
}>;

type RuntimeRequestMetrics = Readonly<{
  idle20Seconds: number;
  outsideCoverage: number;
  panelAndResize: number;
  smallPan: number;
  wheelZoom3Seconds: number;
  zoomButtons: number;
}>;

type SqlConnection = Readonly<{
  end(): Promise<void>;
  execute(sql: string, values: readonly unknown[]): Promise<unknown>;
}>;

type MysqlModule = Readonly<{
  createConnection(
    options: Readonly<{
      database: string;
      host: string;
      password: string;
      port: number;
      user: string;
    }>,
  ): Promise<SqlConnection>;
}>;

type DotenvModule = Readonly<{
  config(options: Readonly<{ override: boolean; path: string; quiet: boolean }>): void;
}>;

const apiBaseUrl = process.env.SKYROUTE_MAP_E2E_API_URL ?? 'http://localhost:3011';
const webBaseUrl = process.env.SKYROUTE_MAP_E2E_WEB_URL ?? 'http://localhost:3010';
const applicationOrigins = new Set([new URL(apiBaseUrl).origin, new URL(webBaseUrl).origin]);
const fixtureIds: FixtureIds = { batteryId: null, droneId: null, planId: null, userId: null };
const apiRequire = createRequire(resolve(process.cwd(), '../api/package.json'));

async function expectJson<T>(response: Awaited<ReturnType<APIRequestContext['post']>>): Promise<T> {
  expect(response.ok(), `API request failed with HTTP ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

async function createRuntimeFixture(api: APIRequestContext): Promise<AuthenticationResponse> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const email = `skyroute-map-qa-${suffix}@example.invalid`;
  const password = `MapRuntime-${suffix}-Pass!`;

  const user = await expectJson<CreatedResource>(
    await api.post('/auth/register', {
      data: { displayName: 'Map runtime QA', email, password },
    }),
  );
  fixtureIds.userId = user.id;

  const authentication = await expectJson<AuthenticationResponse>(
    await api.post('/auth/login', { data: { email, password } }),
  );
  const headers = { Authorization: `Bearer ${authentication.accessToken}` };
  const drone = await expectJson<CreatedResource>(
    await api.post('/drones', {
      data: {
        customSpecs: {
          cruiseSpeedMps: 12,
          maxSpeedMps: 20,
          maxWindSpeedMps: 9,
          nominalFlightMinutes: 30,
          weightKg: 1.2,
        },
        displayName: 'Map runtime drone',
      },
      headers,
    }),
  );
  fixtureIds.droneId = drone.id;

  const battery = await expectJson<CreatedResource>(
    await api.post(`/drones/${drone.id}/batteries`, {
      data: { capacityMilliampHours: 5000, healthPercent: 100, name: 'Map runtime battery' },
      headers,
    }),
  );
  fixtureIds.batteryId = battery.id;

  const plan = await expectJson<CreatedResource>(
    await api.post('/flight-plans', {
      data: {
        batteryId: battery.id,
        name: 'Map runtime plan',
        reservePercent: 20,
        scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
        userDroneId: drone.id,
      },
      headers,
    }),
  );
  fixtureIds.planId = plan.id;
  return authentication;
}

async function cleanupRuntimeFixture(): Promise<void> {
  if (fixtureIds.userId === null) return;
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
    if (fixtureIds.planId !== null) {
      await connection.execute('DELETE FROM waypoints WHERE flight_plan_id = ?', [
        fixtureIds.planId,
      ]);
      await connection.execute('DELETE FROM flight_plans WHERE id = ? AND owner_id = ?', [
        fixtureIds.planId,
        fixtureIds.userId,
      ]);
    }
    if (fixtureIds.batteryId !== null) {
      await connection.execute('DELETE FROM batteries WHERE id = ?', [fixtureIds.batteryId]);
    }
    if (fixtureIds.droneId !== null) {
      await connection.execute('DELETE FROM user_drones WHERE id = ? AND owner_id = ?', [
        fixtureIds.droneId,
        fixtureIds.userId,
      ]);
    }
    await connection.execute('DELETE FROM refresh_token_sessions WHERE user_id = ?', [
      fixtureIds.userId,
    ]);
    await connection.execute(
      "DELETE FROM users WHERE id = ? AND email LIKE 'skyroute-map-qa-%@example.invalid'",
      [fixtureIds.userId],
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

async function waitForMap(page: Page, expectsRestrictedZoneRequest: boolean): Promise<void> {
  await expect(page.locator('.maplibregl-canvas')).toBeVisible({ timeout: 45_000 });
  if (expectsRestrictedZoneRequest) {
    await page.waitForFunction(() => {
      const state = window.__SKYROUTE_MAP_DEBUG__;
      return (state?.counters?.requestSuccessCount ?? 0) >= 1;
    });
  }
}

async function openMapPage(
  context: BrowserContext,
  authentication: AuthenticationResponse,
  mode: MapDebugMode,
): Promise<Page> {
  const page = await context.newPage();
  observeRuntimeErrors(page);
  await page.addInitScript((nextMode: MapDebugMode) => {
    window.__SKYROUTE_MAP_DEBUG__ = { mode: nextMode };
  }, mode);
  await setSession(page, authentication);
  await page.goto(`/flight-plans/${fixtureIds.planId}`);
  await waitForMap(page, mode !== 'NO_API');
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.maplibregl-canvas');
    if (canvas !== null) canvas.dataset.runtimeMapIdentity = 'primary';
  });
  return page;
}

const runtimeErrorsByPage = new WeakMap<Page, string[]>();

function observeRuntimeErrors(page: Page): void {
  const errors: string[] = [];
  runtimeErrorsByPage.set(page, errors);
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    errors.push(
      `network: ${request.failure()?.errorText ?? 'unknown'} ${url.origin}${url.pathname}`,
    );
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    const url = new URL(response.url());
    errors.push(`http: ${response.status()} ${url.origin}${url.pathname}`);
  });
}

function expectNoApplicationRuntimeErrors(snapshot: DebugSnapshot): void {
  const applicationErrors = snapshot.runtimeErrors.filter((error) => {
    if (error.startsWith('pageerror:')) return true;
    if (!error.startsWith('http:') && !error.startsWith('network:')) return false;
    return [...applicationOrigins].some((origin) => error.includes(` ${origin}/`));
  });
  expect(applicationErrors).toEqual([]);
}

async function interactWithMap(page: Page): Promise<void> {
  const canvas = page.locator('.maplibregl-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box === null) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let index = 0; index < 5; index += 1) {
    await page.mouse.wheel(0, index % 2 === 0 ? -260 : 180);
    await page.waitForTimeout(360);
  }
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1_000);
}

async function panMap(page: Page, horizontalPixels: number): Promise<void> {
  const canvas = page.locator('.maplibregl-canvas');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box === null) return;
  const startX = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX + horizontalPixels, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1_000);
}

async function wheelZoomForThreeSeconds(page: Page): Promise<void> {
  const canvas = page.locator('.maplibregl-canvas');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box === null) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let index = 0; index < 10; index += 1) {
    await page.mouse.wheel(0, index % 2 === 0 ? -140 : 120);
    await page.waitForTimeout(320);
  }
  await page.waitForTimeout(1_000);
}

async function exerciseZoomButtons(page: Page): Promise<void> {
  await page.locator('.maplibregl-ctrl-zoom-in').click();
  await page.waitForTimeout(700);
  await page.locator('.maplibregl-ctrl-zoom-out').click();
  await page.waitForTimeout(1_000);
}

async function exercisePanelAndResize(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Mở bảng điểm hành trình/ }).click();
  await expect(page.getByRole('button', { name: 'Đóng bảng điểm hành trình' })).toBeVisible();
  await page.getByRole('button', { name: 'Đóng bảng điểm hành trình' }).click();
  await page.setViewportSize({ height: 760, width: 1180 });
  await page.waitForTimeout(700);
  await page.setViewportSize({ height: 900, width: 1440 });
  await page.waitForTimeout(1_000);
}

async function zoomOutsideLoadedCoverage(page: Page): Promise<void> {
  const zoomOut = page.locator('.maplibregl-ctrl-zoom-out');
  await expect(zoomOut).toBeVisible();
  for (let index = 0; index < 4; index += 1) {
    await zoomOut.click();
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1_000);
}

async function snapshotDebug(page: Page): Promise<DebugSnapshot> {
  const snapshot = await page.evaluate(() => {
    const state = window.__SKYROUTE_MAP_DEBUG__;
    if (state === undefined) throw new Error('Map debug instrumentation is disabled');
    return {
      canvasConnected:
        document.querySelector('[data-runtime-map-identity="primary"]')?.isConnected === true,
      counters: { ...state.counters },
      events: (state.events ?? []).filter((event) =>
        [
          'container.resize-observed',
          'map.created',
          'map.removed',
          'map.resize',
          'restricted-zone.query-key.changed',
          'restricted-zone.request.aborted',
          'restricted-zone.request.failed',
          'restricted-zone.request.started',
          'restricted-zone.request.succeeded',
          'restricted-zone.viewport.ignored',
          'route-map.mounted',
          'route-map.unmounted',
          'source.added',
          'source.removed',
          'source.setData',
          'source.setData.skipped',
          'style.loaded',
        ].includes(event.type),
      ),
      mode: state.mode ?? 'NORMAL',
    };
  });
  return { ...snapshot, runtimeErrors: [...(runtimeErrorsByPage.get(page) ?? [])] };
}

function countSourceUpdates(snapshot: DebugSnapshot, sourceId: string): number {
  return snapshot.events.filter(
    (event) => event.type === 'source.setData' && event.detail.sourceId === sourceId,
  ).length;
}

test.describe('flight plan MapLibre runtime diagnostics', () => {
  let api: APIRequestContext;
  let authentication: AuthenticationResponse;

  test.beforeAll(async () => {
    api = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
    authentication = await createRuntimeFixture(api);
  });

  test.afterAll(async () => {
    await api.dispose();
    await cleanupRuntimeFixture();
  });

  test('records A/B request, source, resize, and lifecycle behavior in real Chrome', async ({
    context,
  }, testInfo) => {
    const results: Record<string, DebugSnapshot> = {};
    let requestMetrics: RuntimeRequestMetrics | null = null;
    for (const mode of [
      'NORMAL',
      'NO_API',
      'NO_SET_DATA',
      'HIDE_RESTRICTED_ZONES',
      'HIDE_OVERLAYS',
    ] as const) {
      const page = await openMapPage(context, authentication, mode);
      if (mode === 'NORMAL') {
        let previousRequestCount = (await snapshotDebug(page)).counters.requestStartCount;
        await page.waitForTimeout(20_000);
        const afterIdle = await snapshotDebug(page);
        const idle20Seconds = afterIdle.counters.requestStartCount - previousRequestCount;
        expect(idle20Seconds).toBe(0);

        previousRequestCount = afterIdle.counters.requestStartCount;
        await panMap(page, 32);
        const afterSmallPan = await snapshotDebug(page);
        const smallPan = afterSmallPan.counters.requestStartCount - previousRequestCount;
        expect(smallPan).toBe(0);

        previousRequestCount = afterSmallPan.counters.requestStartCount;
        await wheelZoomForThreeSeconds(page);
        const afterWheel = await snapshotDebug(page);
        const wheelZoom3Seconds = afterWheel.counters.requestStartCount - previousRequestCount;
        expect(wheelZoom3Seconds).toBeLessThanOrEqual(1);

        previousRequestCount = afterWheel.counters.requestStartCount;
        await exerciseZoomButtons(page);
        const afterButtons = await snapshotDebug(page);
        const zoomButtons = afterButtons.counters.requestStartCount - previousRequestCount;
        expect(zoomButtons).toBeLessThanOrEqual(1);

        previousRequestCount = afterButtons.counters.requestStartCount;
        await exercisePanelAndResize(page);
        const afterPanelAndResize = await snapshotDebug(page);
        const panelAndResize =
          afterPanelAndResize.counters.requestStartCount - previousRequestCount;
        expect(panelAndResize).toBeLessThanOrEqual(1);

        previousRequestCount = afterPanelAndResize.counters.requestStartCount;
        await zoomOutsideLoadedCoverage(page);
        const afterOutsideCoverage = await snapshotDebug(page);
        const outsideCoverage =
          afterOutsideCoverage.counters.requestStartCount - previousRequestCount;
        expect(outsideCoverage).toBeGreaterThanOrEqual(1);
        expect(outsideCoverage).toBeLessThanOrEqual(4);
        requestMetrics = {
          idle20Seconds,
          outsideCoverage,
          panelAndResize,
          smallPan,
          wheelZoom3Seconds,
          zoomButtons,
        };
      } else {
        await interactWithMap(page);
      }
      results[mode] = await snapshotDebug(page);
      expect(results[mode].canvasConnected).toBe(true);
      expect(results[mode].counters.activeRestrictedZoneConsumers).toBe(1);
      expect(results[mode].counters.activeMoveEndListeners).toBe(1);
      expect(results[mode].counters.mapRemoveCount).toBe(0);
      if (['NORMAL', 'HIDE_RESTRICTED_ZONES', 'HIDE_OVERLAYS'].includes(mode)) {
        const screenshotPath = testInfo.outputPath(`map-${mode.toLowerCase()}.png`);
        await page.screenshot({ path: screenshotPath });
        await testInfo.attach(`map-${mode.toLowerCase()}`, {
          contentType: 'image/png',
          path: screenshotPath,
        });
      }
      const video = page.video();
      await page.close();
      if (mode === 'NORMAL' && video !== null) {
        await testInfo.attach('map-normal-video', {
          contentType: 'video/webm',
          path: await video.path(),
        });
      }
    }

    expect(results.NORMAL.counters.requestStartCount).toBeGreaterThanOrEqual(2);
    expect(results.NORMAL.counters.requestStartCount).toBeLessThanOrEqual(5);
    expect(results.NO_API.counters.requestStartCount).toBe(0);
    expect(requestMetrics).not.toBeNull();
    const normalDataVersions = new Set(
      results.NORMAL.events
        .filter((event) => event.type === 'restricted-zone.request.succeeded')
        .map((event) => event.detail.dataVersion),
    );
    expect(normalDataVersions.size).toBeLessThan(results.NORMAL.counters.requestSuccessCount);
    expect(countSourceUpdates(results.NORMAL, 'restricted-zone-analysis-zones')).toBe(
      normalDataVersions.size + 1,
    );
    expect(countSourceUpdates(results.NO_SET_DATA, 'restricted-zone-analysis-zones')).toBe(0);
    expect(countSourceUpdates(results.NO_SET_DATA, 'restricted-zone-selected')).toBe(0);
    for (const [mode, snapshot] of Object.entries(results)) {
      expectNoApplicationRuntimeErrors(snapshot);
      expect(snapshot.counters.mapCreateCount).toBe(1);
      expect(snapshot.counters.mapRemoveCount).toBe(0);
      expect(snapshot.counters.removeSourceCount).toBe(0);
      expect(snapshot.counters.removeLayerCount).toBe(0);
      expect(snapshot.counters.resizeObserverCount).toBeLessThanOrEqual(mode === 'NORMAL' ? 2 : 1);
    }

    await testInfo.attach('map-runtime-ab-results', {
      body: Buffer.from(JSON.stringify({ requestMetrics, results }, null, 2)),
      contentType: 'application/json',
    });
  });

  test('keeps the create wizard map mounted without submitting while entering route step', async ({
    context,
  }, testInfo) => {
    const page = await context.newPage();
    observeRuntimeErrors(page);
    await page.setViewportSize({ height: 844, width: 390 });
    await page.addInitScript(() => {
      window.__SKYROUTE_MAP_DEBUG__ = { mode: 'NORMAL' };
    });
    await setSession(page, authentication);
    let createPlanRequests = 0;
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (request.method() === 'POST' && url.pathname === '/flight-plans') {
        createPlanRequests += 1;
      }
    });

    await page.goto('/flight-plans/new');
    await page.locator('#flight-plan-name').fill('Unsaved map runtime plan');
    await page.locator('#flight-plan-drone').selectOption(fixtureIds.droneId ?? '');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await expect(page.locator('#flight-plan-battery')).toBeEnabled();
    await page.locator('#flight-plan-battery').selectOption(fixtureIds.batteryId ?? '');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await expect(page.getByTestId('flight-plan-final-form')).toBeVisible();
    await waitForMap(page, true);
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.maplibregl-canvas');
      if (canvas !== null) canvas.dataset.runtimeMapIdentity = 'primary';
    });
    await interactWithMap(page);
    const snapshot = await snapshotDebug(page);

    expectNoApplicationRuntimeErrors(snapshot);
    expect(createPlanRequests).toBe(0);
    expect(snapshot.canvasConnected).toBe(true);
    expect(snapshot.counters.mapCreateCount).toBe(1);
    expect(snapshot.counters.activeRestrictedZoneConsumers).toBe(1);
    expect(snapshot.counters.activeMoveEndListeners).toBe(1);
    expect(snapshot.counters.requestStartCount).toBeLessThanOrEqual(2);

    await page
      .getByRole('button', { name: 'Quay lại' })
      .evaluate((button: HTMLButtonElement) => button.click());
    const scheduledAtInput = page.locator('#flight-plan-scheduled-at');
    await expect(scheduledAtInput).toBeVisible();
    const nextScheduledAt = await scheduledAtInput.evaluate((element) => {
      const input = element as HTMLInputElement;
      const date = new Date(input.value);
      date.setHours(date.getHours() + 1);
      const pad = (value: number): string => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
        date.getHours(),
      )}:${pad(date.getMinutes())}`;
    });
    await scheduledAtInput.fill(nextScheduledAt);
    await page
      .getByRole('button', { name: 'Tiếp tục' })
      .evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.getByTestId('flight-plan-final-form')).toBeVisible();
    await expect(page.locator('.maplibregl-canvas')).toBeVisible({ timeout: 45_000 });
    await page.waitForFunction((previousSuccessCount) => {
      return (
        (window.__SKYROUTE_MAP_DEBUG__?.counters?.requestSuccessCount ?? 0) > previousSuccessCount
      );
    }, snapshot.counters.requestSuccessCount);
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.maplibregl-canvas');
      if (canvas !== null) canvas.dataset.runtimeMapIdentity = 'primary';
    });
    const afterEffectiveAtChange = await snapshotDebug(page);
    const effectiveAtRequests =
      afterEffectiveAtChange.counters.requestStartCount - snapshot.counters.requestStartCount;
    expect(effectiveAtRequests).toBe(1);
    expect(afterEffectiveAtChange.counters.mapCreateCount).toBe(2);
    expect(afterEffectiveAtChange.counters.mapRemoveCount).toBe(1);
    expect(afterEffectiveAtChange.canvasConnected).toBe(true);
    expect(createPlanRequests).toBe(0);

    const screenshotPath = testInfo.outputPath('map-create-mobile.png');
    await page.screenshot({ path: screenshotPath });
    await testInfo.attach('map-create-mobile', {
      contentType: 'image/png',
      path: screenshotPath,
    });
    await testInfo.attach('map-runtime-create-results', {
      body: Buffer.from(
        JSON.stringify({ afterEffectiveAtChange, beforeEffectiveAtChange: snapshot }, null, 2),
      ),
      contentType: 'application/json',
    });
    const video = page.video();
    await page.close();
    if (video !== null) {
      await testInfo.attach('map-create-mobile-video', {
        contentType: 'video/webm',
        path: await video.path(),
      });
    }
  });

  test('searches, previews, confirms, saves, and reloads route points without remounting MapLibre', async ({
    context,
  }, testInfo) => {
    const page = await context.newPage();
    observeRuntimeErrors(page);
    await page.setViewportSize({ height: 720, width: 1280 });
    await page.addInitScript(() => {
      window.__SKYROUTE_MAP_DEBUG__ = { mode: 'NORMAL' };
    });
    await setSession(page, authentication);
    let geocodingRequests = 0;
    await page.route('**/geocoding/search?**', async (route) => {
      geocodingRequests += 1;
      const query = new URL(route.request().url()).searchParams.get('q') ?? '';
      const second = query.includes('Hải đăng');
      await route.fulfill({
        body: JSON.stringify({
          attributions: [
            { label: 'MapTiler', url: 'https://www.maptiler.com/copyright/' },
            {
              label: 'OpenStreetMap contributors',
              url: 'https://www.openstreetmap.org/copyright',
            },
          ],
          items: [
            {
              country: 'Việt Nam',
              district: 'Quận 1',
              displayName: second
                ? 'Hải đăng Vũng Tàu, Bà Rịa - Vũng Tàu, Việt Nam'
                : 'Bãi Sau, Vũng Tàu, Bà Rịa - Vũng Tàu, Việt Nam',
              id: second ? 'fixture:lighthouse' : 'fixture:back-beach',
              latitude: second ? 10.333 : 10.3405,
              locality: 'Vũng Tàu',
              longitude: second ? 107.076 : 107.0948,
              name: second ? 'Hải đăng Vũng Tàu' : 'Bãi Sau',
              region: 'Bà Rịa - Vũng Tàu',
              type: 'poi',
            },
          ],
        }),
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': webBaseUrl,
          'access-control-allow-credentials': 'true',
        },
        status: 200,
      });
    });

    await page.goto(`/flight-plans/${fixtureIds.planId}`);
    await waitForMap(page, false);
    await page.locator('.maplibregl-canvas').evaluate((canvas: HTMLCanvasElement) => {
      canvas.dataset.placeSearchMapIdentity = 'primary';
    });
    const initialRouteMarkers = await page.locator('.route-map-marker').count();

    await page.getByRole('button', { name: 'Tìm địa điểm' }).click();
    await page.getByRole('combobox').fill('Bãi Sau Vũng Tàu');
    await expect(page.getByRole('option', { name: /Bãi Sau/ })).toBeVisible();
    await page.getByRole('option', { name: /Bãi Sau/ }).click();
    await expect(page.locator('.route-search-preview-marker')).toBeVisible();
    expect(await page.locator('.route-map-marker').count()).toBe(initialRouteMarkers);
    await expect(page.locator('[data-place-search-map-identity="primary"]')).toBeVisible();
    await page.getByRole('button', { name: 'Dùng làm điểm xuất phát' }).click();
    await expect(page.locator('.route-search-preview-marker')).toHaveCount(0);
    await expect(page.locator('.route-map-marker')).toHaveCount(initialRouteMarkers + 1);

    await page.getByRole('button', { name: 'Tìm địa điểm' }).click();
    await page.getByRole('combobox').fill('Hải đăng Vũng Tàu');
    await page.getByRole('option', { name: /Hải đăng Vũng Tàu/ }).click();
    await expect(page.locator('.route-search-preview-marker')).toBeVisible();
    await page.getByRole('button', { exact: true, name: 'Thêm điểm hành trình' }).click();
    await expect(page.locator('.route-map-marker')).toHaveCount(initialRouteMarkers + 2);
    await expect(page.getByRole('group', { name: /Chi tiết Điểm hành trình 1/ })).toBeVisible();
    expect(geocodingRequests).toBe(2);

    const saveResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'PUT' &&
        url.pathname === `/flight-plans/${fixtureIds.planId}/waypoints`
      );
    });
    await page.getByRole('button', { name: 'Lưu kế hoạch bay' }).click();
    expect((await saveResponse).ok()).toBe(true);
    await page.reload();
    await waitForMap(page, false);
    await expect(page.locator('.route-map-marker')).toHaveCount(initialRouteMarkers + 2);
    const finalSnapshot = await snapshotDebug(page);
    expectNoApplicationRuntimeErrors(finalSnapshot);

    const screenshotPath = testInfo.outputPath('map-place-search.png');
    await page.screenshot({ path: screenshotPath });
    await testInfo.attach('map-place-search', {
      contentType: 'image/png',
      path: screenshotPath,
    });
    await page.close();
  });
});
