import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';

import { TemplateMediaStorageService } from '@api/modules/flight-plan-templates/template-media-storage.service';
import type { ProcessedTemplateImage } from '@api/modules/flight-plan-templates/template-image-processor.service';

const { getSignedUrlMock } = vi.hoisted(() => ({
  getSignedUrlMock: vi.fn().mockResolvedValue('https://signed.example/object?expires=300'),
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: getSignedUrlMock }));

function config(): ConfigService {
  return new ConfigService({
    objectStorage: {
      accessKey: 'test-access',
      bucket: 'private-bucket',
      endpoint: 'http://127.0.0.1:9000',
      forcePathStyle: true,
      region: 'us-east-1',
      secretKey: 'test-secret',
    },
    templateMedia: {
      maxDecodedPixels: 40_000_000,
      maxDimensionPixels: 12_000,
      maxFileBytes: 8_388_608,
      maxImages: 8,
      signedUrlTtlSeconds: 300,
    },
  });
}

const image: ProcessedTemplateImage = {
  card: { bytes: Buffer.from('card-sanitized'), height: 540, width: 960 },
  full: { bytes: Buffer.from('full-sanitized'), height: 1200, width: 1600 },
  mimeType: 'image/webp',
};

function mockSend(): Mock<(command: unknown) => Promise<unknown>> {
  return vi.spyOn(S3Client.prototype, 'send') as unknown as Mock<
    (command: unknown) => Promise<unknown>
  >;
}

afterEach(() => vi.restoreAllMocks());

describe('TemplateMediaStorageService', () => {
  it('stores only sanitized variants under private server-generated keys', async () => {
    const send = mockSend().mockResolvedValue({});
    const stored = await new TemplateMediaStorageService(config()).put('17', image);

    expect(stored.cardStorageKey).toMatch(/^templates\/17\/media\/[0-9a-f-]+\/card\.webp$/);
    expect(stored.fullStorageKey).toMatch(/^templates\/17\/media\/[0-9a-f-]+\/full\.webp$/);
    expect(send).toHaveBeenCalledTimes(2);
    for (const call of send.mock.calls) {
      const command = call[0];
      expect(command).toBeInstanceOf(PutObjectCommand);
      if (!(command instanceof PutObjectCommand)) throw new Error('Expected PutObjectCommand');
      expect(command.input).not.toHaveProperty('ACL');
      expect(command.input.ContentType).toBe('image/webp');
      expect(String(command.input.Key)).not.toMatch(/\.\.\/|secret|original/i);
    }
  });

  it('deletes the first variant when the second upload fails', async () => {
    const send = mockSend()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('storage secret must not escape'))
      .mockResolvedValueOnce({});

    await expect(new TemplateMediaStorageService(config()).put('17', image)).rejects.toMatchObject({
      response: { code: 'FLIGHT_PLAN_TEMPLATE_MEDIA_STORAGE_FAILED' },
    });
    expect(send.mock.calls[2]?.[0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('issues short-lived signed URLs without exposing storage keys in a DTO', async () => {
    const storage = new TemplateMediaStorageService(config());
    await expect(storage.signedUrl('templates/17/media/id/card.webp')).resolves.toContain(
      'https://signed.example/',
    );
    expect(getSignedUrlMock).toHaveBeenCalledWith(expect.any(S3Client), expect.anything(), {
      expiresIn: 300,
    });
  });
});
