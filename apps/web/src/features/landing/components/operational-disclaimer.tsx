import { ShieldAlert } from 'lucide-react';

export function OperationalDisclaimer({ compact = false }: Readonly<{ compact?: boolean }>) {
  return (
    <aside
      aria-labelledby="operational-responsibility-heading"
      className="border-l-4 border-warning bg-warning/5 px-5 py-5 sm:px-6"
    >
      <div className="flex items-start gap-3">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
        <div>
          <h2
            className={compact ? 'text-base font-semibold' : 'text-xl font-semibold'}
            id="operational-responsibility-heading"
          >
            Hỗ trợ lập kế hoạch, không phải phê duyệt chuyến bay
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            SkyRoute là công cụ hỗ trợ quyết định. Hệ thống không cung cấp tư vấn pháp lý, phê duyệt
            của cơ quan hàng không hoặc thay thế quy trình vận hành được chứng nhận. Trạng thái Sẵn
            sàng chỉ cho biết kế hoạch đã đáp ứng các điều kiện hiện có trong SkyRoute; trạng thái
            này không bảo đảm chuyến bay an toàn hoặc hợp pháp.
          </p>
          {!compact ? (
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Người vận hành vẫn chịu trách nhiệm kiểm tra quy định hiện hành, nguồn thông tin không
              phận và NOTAM, thời tiết, điều kiện địa điểm, tình trạng drone và pin cùng hướng dẫn
              của nhà sản xuất trước mỗi chuyến bay. Dữ liệu từ các nguồn bên ngoài, quy tắc và khu
              vực hạn chế có thể thiếu, trễ hoặc lỗi thời. Mức dùng pin, thời lượng và điều kiện
              thực tế có thể khác ước tính.
            </p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
