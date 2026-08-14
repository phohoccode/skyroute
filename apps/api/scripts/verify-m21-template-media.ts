import assert from 'node:assert/strict';

import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import sharp from 'sharp';
import { DataSource } from 'typeorm';

import {
  createObjectStorageClient,
  type ObjectStorageSettings,
} from '../src/config/object-storage.client';
import { environmentFilePaths, parseApplicationEnvironment } from '../src/config/environment';
import type { TemplateMediaSettings } from '../src/config/template-media.config';
import type { StructuredLoggerService } from '../src/common/logging/structured-logger.service';
import { createDatabaseOptions } from '../src/database/database.config';
import type { FlightPlanTemplateMediaResponse } from '../src/modules/flight-plan-templates/dto/flight-plan-template.response';
import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateStatus,
} from '../src/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateMedia } from '../src/modules/flight-plan-templates/entities/flight-plan-template-media.entity';
import { FlightPlanTemplate } from '../src/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateMediaReadService } from '../src/modules/flight-plan-templates/flight-plan-template-media-read.service';
import { FlightPlanTemplateMediaService } from '../src/modules/flight-plan-templates/flight-plan-template-media.service';
import { TemplateImageProcessor } from '../src/modules/flight-plan-templates/template-image-processor.service';
import { TemplateMediaStorageService } from '../src/modules/flight-plan-templates/template-media-storage.service';
import { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });

async function fixtureImage(color: string, label: string): Promise<Buffer> {
  return sharp({ create: { background: color, channels: 3, height: 720, width: 1280 } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Artist: label, Copyright: 'private-gps-context' } } })
    .toBuffer();
}

async function run(): Promise<void> {
  const environment = parseApplicationEnvironment(process.env);
  const suffix = `${process.pid}_${Date.now()}`;
  const database = `skyroute_m21_${suffix}`;
  assert.match(database, /^skyroute_m21_\d+_\d+$/);
  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  let dataSource: DataSource | undefined;
  let created = false;
  const objectStorage: ObjectStorageSettings = {
    accessKey: environment.OBJECT_STORAGE_ACCESS_KEY,
    bucket: environment.OBJECT_STORAGE_BUCKET,
    endpoint: environment.OBJECT_STORAGE_ENDPOINT,
    forcePathStyle: environment.OBJECT_STORAGE_FORCE_PATH_STYLE,
    region: environment.OBJECT_STORAGE_REGION,
    secretKey: environment.OBJECT_STORAGE_SECRET_KEY,
  };
  const templateMedia: TemplateMediaSettings = {
    maxDecodedPixels: environment.TEMPLATE_MEDIA_MAX_DECODED_PIXELS,
    maxDimensionPixels: environment.TEMPLATE_MEDIA_MAX_DIMENSION_PIXELS,
    maxFileBytes: environment.TEMPLATE_MEDIA_MAX_FILE_BYTES,
    maxImages: 3,
    signedUrlTtlSeconds: environment.TEMPLATE_MEDIA_SIGNED_URL_TTL_SECONDS,
  };
  let templateId: string | undefined;

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);

    const users = dataSource.getRepository(User);
    const [owner, viewer] = await users.save([
      users.create({
        archivedAt: null,
        deletedAt: null,
        displayName: 'M21 Owner',
        email: `m21-owner-${suffix}@example.test`,
        lastLoginAt: null,
        passwordHash: 'not-used-by-runtime-verifier',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      }),
      users.create({
        archivedAt: null,
        deletedAt: null,
        displayName: 'M21 Viewer',
        email: `m21-viewer-${suffix}@example.test`,
        lastLoginAt: null,
        passwordHash: 'not-used-by-runtime-verifier',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      }),
    ]);
    const templates = dataSource.getRepository(FlightPlanTemplate);
    const template = await templates.save(
      templates.create({
        archivedAt: null,
        category: FlightPlanTemplateCategory.SCENIC,
        coverMediaId: null,
        currentVersionId: null,
        deletedAt: null,
        description: 'M21 temporary runtime fixture',
        locality: null,
        locationLabel: null,
        name: 'M21 media verifier',
        ownerId: owner.id,
        pendingVersionId: null,
        publishedAt: null,
        region: null,
        sourceFlightPlanId: null,
        status: FlightPlanTemplateStatus.DRAFT,
      }),
    );
    templateId = template.id;
    const config = new ConfigService({ objectStorage, templateMedia });
    const storage = new TemplateMediaStorageService(config);
    const read = new FlightPlanTemplateMediaReadService(dataSource, storage);
    const mediaService = new FlightPlanTemplateMediaService(
      config,
      dataSource,
      new TemplateImageProcessor(config),
      read,
      storage,
      { warn: () => undefined } as unknown as StructuredLoggerService,
    );
    const ownerPrincipal = { role: UserRole.USER, sessionId: 'm21-owner', userId: owner.id };
    const viewerPrincipal = { role: UserRole.USER, sessionId: 'm21-viewer', userId: viewer.id };
    const uploadFixture = async (index: number, color: string) => {
      const buffer = await fixtureImage(color, `private-device-${index}`);
      return mediaService.upload(
        ownerPrincipal,
        template.id,
        {
          buffer,
          mimetype: 'image/jpeg',
          originalname: `fixture-${index}.jpg`,
          size: buffer.length,
        },
        { altText: `M21 sanitized fixture ${index}` },
      );
    };
    const uploaded: FlightPlanTemplateMediaResponse[] = await Promise.all([
      uploadFixture(0, '#136f63'),
      uploadFixture(1, '#d1495b'),
    ]);
    const competingUploads = await Promise.allSettled([
      uploadFixture(2, '#edae49'),
      uploadFixture(3, '#00798c'),
    ]);
    const accepted = competingUploads.filter((result) => result.status === 'fulfilled');
    const rejected = competingUploads.filter((result) => result.status === 'rejected');
    assert.equal(accepted.length, 1);
    assert.equal(rejected.length, 1);
    assert.match(String(rejected[0].reason), /image limit/i);
    uploaded.push(accepted[0].value);
    assert.equal(uploaded.length, 3);
    assert.equal(new URL(uploaded[0].url).origin, new URL(objectStorage.endpoint).origin);
    assert.equal(new URL(uploaded[0].fullUrl).origin, new URL(objectStorage.endpoint).origin);
    const storedBeforeRemoval = await createObjectStorageClient(objectStorage).send(
      new ListObjectsV2Command({
        Bucket: objectStorage.bucket,
        Prefix: `templates/${template.id}/media/`,
      }),
    );
    assert.equal(storedBeforeRemoval.KeyCount ?? 0, 6);
    await mediaService.setCover(ownerPrincipal, template.id, uploaded[1].id);
    await mediaService.reorder(ownerPrincipal, template.id, {
      mediaIds: [uploaded[2].id, uploaded[1].id, uploaded[0].id],
    });
    const rows = await dataSource.getRepository(FlightPlanTemplateMedia).find({
      order: { sortOrder: 'ASC' },
      where: { templateId: template.id },
    });
    assert.deepEqual(
      rows.map((row) => row.id),
      [uploaded[2].id, uploaded[1].id, uploaded[0].id],
    );
    assert.equal(
      (await templates.findOneByOrFail({ id: template.id })).coverMediaId,
      uploaded[1].id,
    );

    await assert.rejects(
      mediaService.setCover(viewerPrincipal, template.id, uploaded[0].id),
      (error: unknown) => String(error).includes('Flight plan template was not found'),
    );
    template.status = FlightPlanTemplateStatus.ARCHIVED;
    await templates.save(template);
    await assert.rejects(
      mediaService.update(ownerPrincipal, template.id, uploaded[0].id, { caption: 'blocked' }),
    );
    template.status = FlightPlanTemplateStatus.DRAFT;
    await templates.save(template);

    const cardResponse = await fetch(uploaded[0].url);
    assert.equal(cardResponse.status, 200);
    assert.equal(cardResponse.headers.get('content-type'), 'image/webp');
    const fullResponse = await fetch(uploaded[0].fullUrl);
    assert.equal(fullResponse.status, 200);
    assert.equal(fullResponse.headers.get('content-type'), 'image/webp');
    const derivative = await fullResponse.arrayBuffer();
    const metadata = await sharp(Buffer.from(derivative)).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.exif, undefined);

    for (const item of uploaded) await mediaService.remove(ownerPrincipal, template.id, item.id);
    assert.equal(
      await dataSource.getRepository(FlightPlanTemplateMedia).countBy({ templateId: template.id }),
      0,
    );
    assert.equal((await templates.findOneByOrFail({ id: template.id })).coverMediaId, null);
    const objects = await createObjectStorageClient(objectStorage).send(
      new ListObjectsV2Command({
        Bucket: objectStorage.bucket,
        Prefix: `templates/${template.id}/media/`,
      }),
    );
    assert.equal(objects.KeyCount ?? 0, 0);
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
  assert.notEqual(templateId, undefined);
}

run()
  .then(() => process.stdout.write('M21 template media runtime verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
