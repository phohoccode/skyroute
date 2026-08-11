import { Binoculars, Camera, Video } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

import type {
  FlightPlanTemplatePoi,
  FlightPlanTemplatePoiType,
  FlightPlanTemplateWaypoint,
} from '../types';

type PoiPresentation = Readonly<{
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
}>;

export const templatePoiPresentations: Readonly<
  Record<FlightPlanTemplatePoiType, PoiPresentation>
> = {
  VIDEO: { icon: Video, label: 'Điểm quay' },
  PHOTO: { icon: Camera, label: 'Điểm chụp ảnh' },
  SCENIC: { icon: Binoculars, label: 'Điểm ngắm cảnh' },
};

export function FlightPlanTemplatePoiLabel({ poi }: Readonly<{ poi: FlightPlanTemplatePoi }>) {
  const presentation = templatePoiPresentations[poi.type];
  const Icon = presentation.icon;
  return (
    <span className="inline-flex items-center gap-1.5 border px-2 py-1 text-xs font-medium">
      <Icon aria-hidden="true" className="size-3.5" />
      {presentation.label}
    </span>
  );
}

export function FlightPlanTemplatePoiSection({
  waypoints,
}: Readonly<{ waypoints: readonly FlightPlanTemplateWaypoint[] }>) {
  const points = waypoints.filter(
    (waypoint): waypoint is FlightPlanTemplateWaypoint & { poi: FlightPlanTemplatePoi } =>
      waypoint.poi !== null,
  );
  return (
    <section aria-labelledby="template-poi-heading" className="space-y-3 border-y py-5">
      <div>
        <h2 className="text-lg font-semibold" id="template-poi-heading">
          Điểm nổi bật trên lộ trình
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Gợi ý nội dung do tác giả mẫu cung cấp, không phải xác nhận an toàn chuyến bay.
        </p>
      </div>
      {points.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Mẫu này chưa có điểm nổi bật được tác giả ghi chú.
        </p>
      ) : (
        <ol className="grid gap-3 md:grid-cols-2">
          {points.map((waypoint) => (
            <li className="min-w-0 border p-4" key={waypoint.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 break-words font-medium">{waypoint.poi.title}</h3>
                <FlightPlanTemplatePoiLabel poi={waypoint.poi} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {waypoint.type === 'HOME' ? 'Điểm xuất phát' : `Điểm ${waypoint.order}`}
              </p>
              {waypoint.poi.description === null ? null : (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                  {waypoint.poi.description}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
