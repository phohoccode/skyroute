function HelpSection({ children, title }: Readonly<{ children: React.ReactNode; title: string }>) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function RestrictedZoneHelpContent() {
  return (
    <>
      <HelpSection title="Vòng đời khu vực hạn chế">
        <p>
          Bản nháp có thể được chỉnh sửa và không ảnh hưởng phân tích. Sau khi kiểm tra hình học,
          phát hành để phiên bản có thể được dùng cho phân tích mới. Phiên bản đã phát hành cần một
          bản nháp phiên bản mới nếu muốn thay đổi.
        </p>
      </HelpSection>
      <HelpSection title="Chỉnh sửa hình học">
        <ul className="list-disc space-y-1 pl-5">
          <li>Dùng chế độ Di chuyển bản đồ để thay đổi khung nhìn.</li>
          <li>Dùng Thêm vùng rời để tạo thêm một phần MultiPolygon.</li>
          <li>Dùng Chỉnh sửa hình để kéo vùng, đỉnh hoặc điểm giữa cạnh.</li>
          <li>GeoJSON phải dùng tọa độ kinh độ, vĩ độ theo SRID 4326.</li>
        </ul>
      </HelpSection>
      <HelpSection title="Kiểm tra trước khi lưu">
        <p>
          Xem trạng thái validation, khoảng hiệu lực, độ cao và nguồn dữ liệu. Hoàn tác hoặc làm lại
          chỉ thay đổi bản nháp trong editor; dữ liệu chỉ được lưu khi bạn bấm Lưu bản nháp.
        </p>
      </HelpSection>
      <HelpSection title="Phát hành và lưu trữ">
        <p>
          Phát hành chỉ ảnh hưởng các phân tích mới phù hợp khoảng hiệu lực. Lưu trữ không xóa dữ
          liệu và không sửa các báo cáo lịch sử đã dùng phiên bản này.
        </p>
      </HelpSection>
    </>
  );
}
