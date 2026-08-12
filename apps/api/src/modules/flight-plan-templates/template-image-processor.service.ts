import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';

import type { TemplateMediaSettings } from '@api/config/template-media.config';

import { FlightPlanTemplateMediaInvalidException } from './flight-plan-template.exceptions';

const supportedInputs = {
  jpeg: { extensions: new Set(['.jpg', '.jpeg']), mimeType: 'image/jpeg' },
  png: { extensions: new Set(['.png']), mimeType: 'image/png' },
  webp: { extensions: new Set(['.webp']), mimeType: 'image/webp' },
} as const;

export type ProcessedTemplateImage = Readonly<{
  card: Readonly<{ bytes: Buffer; height: number; width: number }>;
  full: Readonly<{ bytes: Buffer; height: number; width: number }>;
  mimeType: 'image/webp';
}>;

function extensionOf(filename: string): string {
  const match = /(?:^|\/|\\)([^/\\]+)$/.exec(filename);
  const name = match?.[1] ?? '';
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
}

@Injectable()
export class TemplateImageProcessor {
  private readonly settings: TemplateMediaSettings;

  public constructor(config: ConfigService) {
    this.settings = config.getOrThrow<TemplateMediaSettings>('templateMedia');
  }

  public async process(
    input: Readonly<{
      bytes: Buffer;
      filename: string;
      mimeType: string;
    }>,
  ): Promise<ProcessedTemplateImage> {
    if (input.bytes.byteLength === 0 || input.bytes.byteLength > this.settings.maxFileBytes) {
      throw new FlightPlanTemplateMediaInvalidException('The image exceeds the allowed file size');
    }

    try {
      const source = sharp(input.bytes, {
        animated: false,
        failOn: 'error',
        limitInputPixels: this.settings.maxDecodedPixels,
      });
      const metadata = await source.metadata();
      const format = metadata.format as keyof typeof supportedInputs | undefined;
      const policy = format === undefined ? undefined : supportedInputs[format];
      if (
        policy === undefined ||
        input.mimeType.toLowerCase() !== policy.mimeType ||
        !policy.extensions.has(extensionOf(input.filename)) ||
        metadata.width === undefined ||
        metadata.height === undefined ||
        metadata.width > this.settings.maxDimensionPixels ||
        metadata.height > this.settings.maxDimensionPixels ||
        metadata.width * metadata.height > this.settings.maxDecodedPixels ||
        (metadata.pages ?? 1) !== 1
      ) {
        throw new FlightPlanTemplateMediaInvalidException();
      }

      const [card, full] = await Promise.all([
        this.createVariant(input.bytes, 960, 540),
        this.createVariant(input.bytes, 2400, 2400),
      ]);
      return { card, full, mimeType: 'image/webp' };
    } catch (error) {
      if (error instanceof FlightPlanTemplateMediaInvalidException) throw error;
      throw new FlightPlanTemplateMediaInvalidException();
    }
  }

  private async createVariant(
    bytes: Buffer,
    width: number,
    height: number,
  ): Promise<Readonly<{ bytes: Buffer; height: number; width: number }>> {
    const result = await sharp(bytes, {
      animated: false,
      failOn: 'error',
      limitInputPixels: this.settings.maxDecodedPixels,
    })
      .rotate()
      .resize({ fit: 'inside', height, width, withoutEnlargement: true })
      .webp({ effort: 4, quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { bytes: result.data, height: result.info.height, width: result.info.width };
  }
}
