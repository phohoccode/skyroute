import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import type { TemplateMediaSettings } from '@api/config/template-media.config';
import {
  createObjectStorageClient,
  type ObjectStorageSettings,
  validateObjectStorageCredentials,
  validateObjectStorageSettings,
} from '@api/config/object-storage.client';

import { FlightPlanTemplateMediaStorageException } from './flight-plan-template.exceptions';
import type { ProcessedTemplateImage } from './template-image-processor.service';

export type StoredTemplateImage = Readonly<{
  cardStorageKey: string;
  fullStorageKey: string;
}>;

@Injectable()
export class TemplateMediaStorageService {
  private readonly bucket: string;
  private readonly client;
  private readonly settings: ObjectStorageSettings;
  private readonly signedUrlTtlSeconds: number;

  public constructor(config: ConfigService) {
    this.settings = config.getOrThrow<ObjectStorageSettings>('objectStorage');
    validateObjectStorageSettings(this.settings);
    this.bucket = this.settings.bucket;
    this.client = createObjectStorageClient(this.settings);
    this.signedUrlTtlSeconds =
      config.getOrThrow<TemplateMediaSettings>('templateMedia').signedUrlTtlSeconds;
  }

  public async put(
    templateId: string,
    image: ProcessedTemplateImage,
  ): Promise<StoredTemplateImage> {
    validateObjectStorageCredentials(this.settings);
    const assetId = randomUUID();
    const cardStorageKey = `templates/${templateId}/media/${assetId}/card.webp`;
    const fullStorageKey = `templates/${templateId}/media/${assetId}/full.webp`;
    const uploaded: string[] = [];
    try {
      await this.putObject(cardStorageKey, image.card.bytes);
      uploaded.push(cardStorageKey);
      await this.putObject(fullStorageKey, image.full.bytes);
      uploaded.push(fullStorageKey);
      return { cardStorageKey, fullStorageKey };
    } catch {
      await Promise.allSettled(uploaded.map((key) => this.deleteObject(key)));
      throw new FlightPlanTemplateMediaStorageException();
    }
  }

  public async delete(keys: readonly string[]): Promise<void> {
    validateObjectStorageCredentials(this.settings);
    try {
      await Promise.all(keys.map((key) => this.deleteObject(key)));
    } catch {
      throw new FlightPlanTemplateMediaStorageException();
    }
  }

  public async signedUrl(storageKey: string): Promise<string> {
    validateObjectStorageCredentials(this.settings);
    try {
      return await getSignedUrl(
        this.client,
        new GetObjectCommand({ Bucket: this.bucket, Key: storageKey }),
        { expiresIn: this.signedUrlTtlSeconds },
      );
    } catch {
      throw new FlightPlanTemplateMediaStorageException();
    }
  }

  private putObject(key: string, bytes: Buffer): Promise<unknown> {
    return this.client.send(
      new PutObjectCommand({
        Body: bytes,
        Bucket: this.bucket,
        CacheControl: `private, max-age=${this.signedUrlTtlSeconds}`,
        ContentLength: bytes.byteLength,
        ContentType: 'image/webp',
        Key: key,
      }),
    );
  }

  private deleteObject(key: string): Promise<unknown> {
    return this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
