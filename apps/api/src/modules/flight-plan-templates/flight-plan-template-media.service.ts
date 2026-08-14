import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import type { TemplateMediaSettings } from '@api/config/template-media.config';

import type {
  ReorderFlightPlanTemplateMediaDto,
  UpdateFlightPlanTemplateMediaDto,
  UploadFlightPlanTemplateMediaDto,
} from './dto/flight-plan-template.dto';
import type { FlightPlanTemplateMediaResponse } from './dto/flight-plan-template.response';
import { FlightPlanTemplateStatus } from './entities/flight-plan-template.enums';
import { FlightPlanTemplateMedia } from './entities/flight-plan-template-media.entity';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import {
  FlightPlanTemplateMediaInvalidException,
  FlightPlanTemplateMediaLimitExceededException,
  FlightPlanTemplateMediaNotFoundException,
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplateStateConflictException,
} from './flight-plan-template.exceptions';
import { FlightPlanTemplateMediaReadService } from './flight-plan-template-media-read.service';
import { TemplateImageProcessor } from './template-image-processor.service';
import { TemplateMediaStorageService } from './template-media-storage.service';

export type UploadedTemplateImage = Readonly<{
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}>;

@Injectable()
export class FlightPlanTemplateMediaService {
  private readonly settings: TemplateMediaSettings;

  public constructor(
    config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly processor: TemplateImageProcessor,
    private readonly read: FlightPlanTemplateMediaReadService,
    private readonly storage: TemplateMediaStorageService,
    private readonly logger: StructuredLoggerService,
  ) {
    this.settings = config.getOrThrow<TemplateMediaSettings>('templateMedia');
  }

  public async upload(
    principal: AuthenticatedPrincipal,
    templateId: string,
    file: UploadedTemplateImage | undefined,
    input: UploadFlightPlanTemplateMediaDto,
  ): Promise<FlightPlanTemplateMediaResponse> {
    if (file === undefined)
      throw new FlightPlanTemplateMediaInvalidException('An image file is required');
    if (file.size !== file.buffer.byteLength) throw new FlightPlanTemplateMediaInvalidException();
    await this.assertOwnedMutable(templateId, principal.userId);
    const image = await this.processor.process({
      bytes: file.buffer,
      filename: file.originalname,
      mimeType: file.mimetype,
    });
    const stored = await this.storage.put(templateId, image);
    let media: FlightPlanTemplateMedia;
    try {
      media = await this.dataSource.transaction(async (manager) => {
        await this.loadOwnedMutable(manager, templateId, principal.userId, true);
        const repository = manager.getRepository(FlightPlanTemplateMedia);
        const count = await repository.countBy({ templateId });
        if (count >= this.settings.maxImages) {
          throw new FlightPlanTemplateMediaLimitExceededException();
        }
        const maximum = await repository
          .createQueryBuilder('media')
          .select('MAX(media.sort_order)', 'maximum')
          .where('media.template_id = :templateId', { templateId })
          .getRawOne<Readonly<{ maximum: number | string | null }>>();
        return repository.save(
          repository.create({
            altText: input.altText,
            caption: input.caption ?? null,
            cardByteSize: image.card.bytes.byteLength,
            cardStorageKey: stored.cardStorageKey,
            fullByteSize: image.full.bytes.byteLength,
            fullStorageKey: stored.fullStorageKey,
            height: image.full.height,
            mimeType: image.mimeType,
            sortOrder: Number(maximum?.maximum ?? -1) + 1,
            templateId,
            width: image.full.width,
          }),
        );
      });
    } catch (error) {
      await this.cleanupStoredObjects(
        [stored.cardStorageKey, stored.fullStorageKey],
        templateId,
        'upload-rollback',
      );
      throw error;
    }
    return this.read.toMediaResponse(media);
  }

  public async update(
    principal: AuthenticatedPrincipal,
    templateId: string,
    mediaId: string,
    input: UpdateFlightPlanTemplateMediaDto,
  ): Promise<FlightPlanTemplateMediaResponse> {
    const media = await this.dataSource.transaction(async (manager) => {
      await this.loadOwnedMutable(manager, templateId, principal.userId, true);
      const item = await this.loadMedia(manager, templateId, mediaId, true);
      if (input.altText !== undefined) item.altText = input.altText;
      if (input.caption !== undefined) item.caption = input.caption;
      return manager.getRepository(FlightPlanTemplateMedia).save(item);
    });
    return this.read.toMediaResponse(media);
  }

  public async setCover(
    principal: AuthenticatedPrincipal,
    templateId: string,
    mediaId: string,
  ): Promise<FlightPlanTemplateMediaResponse> {
    const media = await this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedMutable(manager, templateId, principal.userId, true);
      const item = await this.loadMedia(manager, templateId, mediaId, false);
      template.coverMediaId = item.id;
      await manager.getRepository(FlightPlanTemplate).save(template);
      return item;
    });
    return this.read.toMediaResponse(media);
  }

  public async reorder(
    principal: AuthenticatedPrincipal,
    templateId: string,
    input: ReorderFlightPlanTemplateMediaDto,
  ): Promise<readonly FlightPlanTemplateMediaResponse[]> {
    const items = await this.dataSource.transaction(async (manager) => {
      await this.loadOwnedMutable(manager, templateId, principal.userId, true);
      const repository = manager.getRepository(FlightPlanTemplateMedia);
      const current = await repository.find({ order: { sortOrder: 'ASC' }, where: { templateId } });
      if (
        current.length !== input.mediaIds.length ||
        current.some((item) => !input.mediaIds.includes(item.id))
      ) {
        throw new FlightPlanTemplateMediaNotFoundException();
      }
      await repository
        .createQueryBuilder()
        .update()
        .set({ sortOrder: () => `sort_order + ${this.settings.maxImages + 100}` })
        .where('template_id = :templateId', { templateId })
        .execute();
      const byId = new Map(current.map((item) => [item.id, item]));
      const ordered = input.mediaIds.map((id, index) => {
        const item = byId.get(id);
        if (item === undefined) throw new FlightPlanTemplateMediaNotFoundException();
        item.sortOrder = index;
        return item;
      });
      return repository.save(ordered);
    });
    return Promise.all(items.map((item) => this.read.toMediaResponse(item)));
  }

  public async remove(
    principal: AuthenticatedPrincipal,
    templateId: string,
    mediaId: string,
  ): Promise<void> {
    const keys = await this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedMutable(manager, templateId, principal.userId, true);
      const item = await this.loadMedia(manager, templateId, mediaId, true);
      if (template.coverMediaId === item.id) {
        template.coverMediaId = null;
        await manager.getRepository(FlightPlanTemplate).save(template);
      }
      await manager.getRepository(FlightPlanTemplateMedia).remove(item);
      return [item.cardStorageKey, item.fullStorageKey] as const;
    });
    await this.cleanupStoredObjects(keys, templateId, 'delete-after-commit', mediaId);
  }

  private async cleanupStoredObjects(
    keys: readonly string[],
    templateId: string,
    operation: 'delete-after-commit' | 'upload-rollback',
    mediaId?: string,
  ): Promise<void> {
    try {
      await this.storage.delete(keys);
    } catch (error: unknown) {
      this.logger.warn(
        'Template media object cleanup failed',
        {
          errorType: error instanceof Error ? error.name : typeof error,
          ...(mediaId === undefined ? {} : { mediaId }),
          operation,
          templateId,
        },
        FlightPlanTemplateMediaService.name,
      );
    }
  }

  private async assertOwnedMutable(templateId: string, ownerId: string): Promise<void> {
    await this.dataSource.transaction((manager) =>
      this.loadOwnedMutable(manager, templateId, ownerId, false),
    );
  }

  private async loadOwnedMutable(
    manager: EntityManager,
    templateId: string,
    ownerId: string,
    lock: boolean,
  ): Promise<FlightPlanTemplate> {
    const query = manager
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .where('template.id = :templateId', { templateId })
      .andWhere('template.owner_id = :ownerId', { ownerId })
      .andWhere('template.deleted_at IS NULL');
    if (lock) query.setLock('pessimistic_write');
    const template = await query.getOne();
    if (template === null) throw new FlightPlanTemplateNotFoundException();
    if (template.status === FlightPlanTemplateStatus.ARCHIVED) {
      throw new FlightPlanTemplateStateConflictException();
    }
    return template;
  }

  private async loadMedia(
    manager: EntityManager,
    templateId: string,
    mediaId: string,
    lock: boolean,
  ): Promise<FlightPlanTemplateMedia> {
    const query = manager
      .getRepository(FlightPlanTemplateMedia)
      .createQueryBuilder('media')
      .where('media.id = :mediaId', { mediaId })
      .andWhere('media.template_id = :templateId', { templateId });
    if (lock) query.setLock('pessimistic_write');
    const media = await query.getOne();
    if (media === null) throw new FlightPlanTemplateMediaNotFoundException();
    return media;
  }
}
