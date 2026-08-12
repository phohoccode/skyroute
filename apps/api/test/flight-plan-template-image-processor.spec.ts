import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { TemplateImageProcessor } from '@api/modules/flight-plan-templates/template-image-processor.service';

function processor(overrides: Readonly<Record<string, number>> = {}): TemplateImageProcessor {
  return new TemplateImageProcessor(
    new ConfigService({
      templateMedia: {
        maxDecodedPixels: 40_000_000,
        maxDimensionPixels: 12_000,
        maxFileBytes: 8_388_608,
        maxImages: 8,
        signedUrlTtlSeconds: 300,
        ...overrides,
      },
    }),
  );
}

async function jpegWithMetadata(): Promise<Buffer> {
  return sharp({
    create: { background: { b: 40, g: 120, r: 220 }, channels: 3, height: 120, width: 240 },
  })
    .jpeg()
    .withMetadata({
      exif: {
        IFD0: { Artist: 'private-owner', Copyright: 'private-location' },
      },
      orientation: 6,
    })
    .toBuffer();
}

describe('TemplateImageProcessor', () => {
  it('normalizes orientation, strips metadata and emits bounded WebP variants', async () => {
    const result = await processor().process({
      bytes: await jpegWithMetadata(),
      filename: 'flight.JPG',
      mimeType: 'image/jpeg',
    });
    const card = await sharp(result.card.bytes).metadata();
    const full = await sharp(result.full.bytes).metadata();

    expect(result.mimeType).toBe('image/webp');
    expect(card.format).toBe('webp');
    expect(full.format).toBe('webp');
    expect(card.exif).toBeUndefined();
    expect(full.exif).toBeUndefined();
    expect(full.width).toBe(120);
    expect(full.height).toBe(240);
  });

  it('accepts static PNG and WebP but rejects MIME or extension spoofing', async () => {
    const png = await sharp({
      create: {
        background: { alpha: 0.5, b: 0, g: 200, r: 0 },
        channels: 4,
        height: 10,
        width: 10,
      },
    })
      .png()
      .toBuffer();
    const webp = await sharp(png).webp().toBuffer();
    await expect(
      processor().process({ bytes: png, filename: 'map.png', mimeType: 'image/png' }),
    ).resolves.toMatchObject({ mimeType: 'image/webp' });
    await expect(
      processor().process({ bytes: webp, filename: 'map.webp', mimeType: 'image/webp' }),
    ).resolves.toMatchObject({ mimeType: 'image/webp' });
    await expect(
      processor().process({ bytes: png, filename: 'map.jpg', mimeType: 'image/jpeg' }),
    ).rejects.toMatchObject({ response: { code: 'FLIGHT_PLAN_TEMPLATE_MEDIA_INVALID' } });
  });

  it('rejects corrupt, unsupported and over-pixel inputs without retaining raw bytes', async () => {
    await expect(
      processor().process({
        bytes: Buffer.from('<svg><script>alert(1)</script></svg>'),
        filename: 'map.svg',
        mimeType: 'image/svg+xml',
      }),
    ).rejects.toMatchObject({ response: { code: 'FLIGHT_PLAN_TEMPLATE_MEDIA_INVALID' } });
    const png = await sharp({
      create: { background: 'black', channels: 3, height: 20, width: 20 },
    })
      .png()
      .toBuffer();
    await expect(
      processor({ maxDecodedPixels: 300 }).process({
        bytes: png,
        filename: 'large.png',
        mimeType: 'image/png',
      }),
    ).rejects.toMatchObject({ response: { code: 'FLIGHT_PLAN_TEMPLATE_MEDIA_INVALID' } });
  });
});
