import { Bookmark, Plane, Star, Users } from 'lucide-react';

const ratingFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});

export function FlightPlanTemplateMetrics({
  averageRating,
  confirmedFlightCount,
  ratingCount,
  saveCount,
  useCount,
}: Readonly<{
  averageRating: number | null;
  confirmedFlightCount: number;
  ratingCount: number;
  saveCount: number;
  useCount: number;
}>) {
  return (
    <>
      <div className="flex items-center gap-1.5">
        <Star aria-hidden="true" className="size-3.5" />
        <dt className="sr-only">Đánh giá mẫu</dt>
        <dd>
          {averageRating === null
            ? 'Chưa có đánh giá'
            : `${ratingFormatter.format(averageRating)} (${ratingCount})`}
        </dd>
      </div>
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
