import { Bookmark, Plane, Users } from 'lucide-react';

export function FlightPlanTemplateMetrics({
  confirmedFlightCount,
  saveCount,
  useCount,
}: Readonly<{ confirmedFlightCount: number; saveCount: number; useCount: number }>) {
  return (
    <>
      <div className="flex items-center gap-1.5">
        <Users aria-hidden="true" className="size-3.5" />
        <dt className="sr-only">Số lần sử dụng</dt>
        <dd>{useCount} lượt dùng</dd>
      </div>
      <div className="flex items-center gap-1.5">
        <Bookmark aria-hidden="true" className="size-3.5" />
        <dt className="sr-only">Số lượt lưu</dt>
        <dd>{saveCount} lượt lưu</dd>
      </div>
      <div className="flex items-center gap-1.5">
        <Plane aria-hidden="true" className="size-3.5" />
        <dt className="sr-only">Số chuyến bay đã xác nhận</dt>
        <dd>{confirmedFlightCount} chuyến bay đã xác nhận</dd>
      </div>
    </>
  );
}
