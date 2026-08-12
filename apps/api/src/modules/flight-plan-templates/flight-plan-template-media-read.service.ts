import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import type {
  FlightPlanTemplateCoverResponse,
  FlightPlanTemplateListItemResponse,
  FlightPlanTemplateMediaResponse,
  FlightPlanTemplateResponse,
  UsedFlightPlanTemplateListItemResponse,
} from './dto/flight-plan-template.response';
import { FlightPlanTemplateMedia } from './entities/flight-plan-template-media.entity';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { TemplateMediaStorageService } from './template-media-storage.service';

@Injectable()
export class FlightPlanTemplateMediaReadService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly storage: TemplateMediaStorageService,
  ) {}

  public async enrichList<T extends FlightPlanTemplateListItemResponse>(
    items: readonly T[],
  ): Promise<readonly T[]> {
    if (items.length === 0) return items;
    const templates = await this.dataSource.getRepository(FlightPlanTemplate).find({
      select: { coverMediaId: true, id: true },
      where: { id: In(items.map((item) => item.id)) },
    });
    const coverIds = templates.flatMap((template) =>
      template.coverMediaId === null ? [] : [template.coverMediaId],
    );
    const media =
      coverIds.length === 0
        ? []
        : await this.dataSource.getRepository(FlightPlanTemplateMedia).findBy({ id: In(coverIds) });
    const coverIdByTemplate = new Map(
      templates.map((template) => [template.id, template.coverMediaId]),
    );
    const covers = new Map<string, FlightPlanTemplateCoverResponse>();
    await Promise.all(
      media.map(async (item) => {
        covers.set(item.id, await this.toCover(item));
      }),
    );
    return items.map((item) => {
      const coverId = coverIdByTemplate.get(item.id);
      return {
        ...item,
        cover: coverId === null || coverId === undefined ? null : (covers.get(coverId) ?? null),
      };
    });
  }

  public async enrichDetail(
    response: FlightPlanTemplateResponse,
  ): Promise<FlightPlanTemplateResponse> {
    const gallery = await this.dataSource.getRepository(FlightPlanTemplateMedia).find({
      order: { sortOrder: 'ASC', id: 'ASC' },
      where: { templateId: response.id },
    });
    const media = await Promise.all(gallery.map((item) => this.toMedia(item)));
    const template = await this.dataSource.getRepository(FlightPlanTemplate).findOne({
      select: { coverMediaId: true },
      where: { id: response.id },
    });
    const resolvedCover =
      template?.coverMediaId === null || template?.coverMediaId === undefined
        ? null
        : (media.find((item) => item.id === template.coverMediaId) ?? null);
    return { ...response, cover: resolvedCover, gallery: media };
  }

  public async enrichUsed(
    items: readonly UsedFlightPlanTemplateListItemResponse[],
  ): Promise<readonly UsedFlightPlanTemplateListItemResponse[]> {
    const available = items.flatMap((item) => (item.template === null ? [] : [item.template]));
    const enriched = await this.enrichList(available);
    const byId = new Map(enriched.map((item) => [item.id, item]));
    return items.map((item) => ({
      ...item,
      template: item.template === null ? null : (byId.get(item.template.id) ?? item.template),
    }));
  }

  public toMediaResponse(item: FlightPlanTemplateMedia): Promise<FlightPlanTemplateMediaResponse> {
    return this.toMedia(item);
  }

  private async toCover(item: FlightPlanTemplateMedia): Promise<FlightPlanTemplateCoverResponse> {
    return {
      altText: item.altText,
      height: item.height,
      id: item.id,
      url: await this.storage.signedUrl(item.cardStorageKey),
      width: item.width,
    };
  }

  private async toMedia(item: FlightPlanTemplateMedia): Promise<FlightPlanTemplateMediaResponse> {
    const [url, fullUrl] = await Promise.all([
      this.storage.signedUrl(item.cardStorageKey),
      this.storage.signedUrl(item.fullStorageKey),
    ]);
    return {
      altText: item.altText,
      caption: item.caption,
      fullUrl,
      height: item.height,
      id: item.id,
      sortOrder: item.sortOrder,
      url,
      width: item.width,
    };
  }
}
