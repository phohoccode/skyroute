import { describe, expect, it, vi } from 'vitest';

import type { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { FlightPlanTemplateMediaService } from '@api/modules/flight-plan-templates/flight-plan-template-media.service';
import type { FlightPlanTemplateMediaReadService } from '@api/modules/flight-plan-templates/flight-plan-template-media-read.service';
import type { TemplateImageProcessor } from '@api/modules/flight-plan-templates/template-image-processor.service';
import type { TemplateMediaStorageService } from '@api/modules/flight-plan-templates/template-media-storage.service';
import { UserRole } from '@api/modules/users/entities/user.enums';

function fixture() {
  const transaction = vi.fn();
  const process = vi.fn().mockResolvedValue({
    card: { bytes: Buffer.from('card'), height: 180, width: 320 },
    full: { bytes: Buffer.from('full'), height: 720, width: 1280 },
    mimeType: 'image/webp',
  });
  const put = vi.fn().mockResolvedValue({
    cardStorageKey: 'private-card-key',
    fullStorageKey: 'private-full-key',
  });
  const removeObjects = vi.fn();
  const toMediaResponse = vi.fn();
  const warn = vi.fn();
  const service = new FlightPlanTemplateMediaService(
    {
      getOrThrow: vi.fn().mockReturnValue({ maxImages: 8 }),
    } as never,
    { transaction } as never,
    { process } as unknown as TemplateImageProcessor,
    { toMediaResponse } as unknown as FlightPlanTemplateMediaReadService,
    { delete: removeObjects, put } as unknown as TemplateMediaStorageService,
    { warn } as unknown as StructuredLoggerService,
  );

  return { process, put, removeObjects, service, toMediaResponse, transaction, warn };
}

describe('FlightPlanTemplateMediaService storage compensation', () => {
  it('preserves the database error when rollback object cleanup also fails', async () => {
    const test = fixture();
    const databaseError = new Error('database write failed');
    test.transaction.mockResolvedValueOnce(undefined).mockRejectedValueOnce(databaseError);
    test.removeObjects.mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(
      test.service.upload(
        { role: UserRole.USER, sessionId: 'session-1', userId: 'user-1' },
        'template-1',
        {
          buffer: Buffer.from('image'),
          mimetype: 'image/png',
          originalname: 'route.png',
          size: 5,
        },
        { altText: 'Route overview' },
      ),
    ).rejects.toBe(databaseError);

    expect(test.removeObjects).toHaveBeenCalledWith(['private-card-key', 'private-full-key']);
    expect(test.warn).toHaveBeenCalledWith(
      'Template media object cleanup failed',
      expect.objectContaining({ operation: 'upload-rollback', templateId: 'template-1' }),
      FlightPlanTemplateMediaService.name,
    );
    expect(test.warn.mock.calls[0]?.[1]).not.toHaveProperty('keys');
  });

  it('keeps a committed delete successful when object cleanup is temporarily unavailable', async () => {
    const test = fixture();
    test.transaction.mockResolvedValueOnce(['private-card-key', 'private-full-key']);
    test.removeObjects.mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(
      test.service.remove(
        { role: UserRole.USER, sessionId: 'session-1', userId: 'user-1' },
        'template-1',
        'media-1',
      ),
    ).resolves.toBeUndefined();

    expect(test.warn).toHaveBeenCalledWith(
      'Template media object cleanup failed',
      expect.objectContaining({
        mediaId: 'media-1',
        operation: 'delete-after-commit',
        templateId: 'template-1',
      }),
      FlightPlanTemplateMediaService.name,
    );
    expect(test.warn.mock.calls[0]?.[1]).not.toHaveProperty('keys');
  });

  it('does not delete committed objects when response URL generation fails', async () => {
    const test = fixture();
    const responseError = new Error('signed URL unavailable');
    test.transaction
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ id: 'media-1', templateId: 'template-1' });
    test.toMediaResponse.mockRejectedValueOnce(responseError);

    await expect(
      test.service.upload(
        { role: UserRole.USER, sessionId: 'session-1', userId: 'user-1' },
        'template-1',
        {
          buffer: Buffer.from('image'),
          mimetype: 'image/png',
          originalname: 'route.png',
          size: 5,
        },
        { altText: 'Route overview' },
      ),
    ).rejects.toBe(responseError);

    expect(test.removeObjects).not.toHaveBeenCalled();
  });
});
