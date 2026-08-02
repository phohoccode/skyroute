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
            Hỗ trợ lập kế hoạch, không thay thế quyết định của người vận hành
          </h2>

          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            SkyRoute giúp bạn lập kế hoạch và cung cấp thông tin hỗ trợ trước chuyến bay. Hệ thống
            không thay thế quy trình vận hành, không phê duyệt chuyến bay và không cung cấp tư vấn
            pháp lý. Trạng thái <strong>Sẵn sàng</strong> chỉ phản ánh rằng kế hoạch đáp ứng các
            điều kiện được kiểm tra trong SkyRoute, không đồng nghĩa chuyến bay chắc chắn an toàn
            hoặc tuân thủ mọi quy định.
          </p>

          {!compact ? (
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Trước mỗi chuyến bay, người vận hành cần xác minh quy định hiện hành, khu vực hạn chế
              bay, NOTAM, thời tiết, điều kiện thực tế tại địa điểm, tình trạng drone, pin và hướng
              dẫn của nhà sản xuất. Dữ liệu từ các nguồn bên ngoài có thể được cập nhật chậm hoặc
              không đầy đủ; các kết quả ước tính về pin, thời gian bay và quãng đường chỉ mang tính
              tham khảo.
            </p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
