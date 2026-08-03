function HelpSection({ children, title }: Readonly<{ children: React.ReactNode; title: string }>) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function SafetyRuleHelpContent() {
  return (
    <>
      <HelpSection title="Quy tắc an toàn dùng để làm gì?">
        <p>
          Quy tắc an toàn được dùng khi phân tích kế hoạch bay để xác định vấn đề chặn, mức trừ điểm
          và trạng thái an toàn. Kết quả hỗ trợ lập kế hoạch, không phải phê duyệt pháp lý hoặc bảo
          đảm chuyến bay an toàn tuyệt đối.
        </p>
      </HelpSection>

      <HelpSection title="Vòng đời một phiên bản">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Tạo và chỉnh sửa bản nháp.</li>
          <li>Lưu thay đổi vào bản nháp.</li>
          <li>Chọn Xem trước và kiểm tra để chạy validation và xem phần thay đổi.</li>
          <li>Phát hành khi toàn bộ điều kiện đã đạt.</li>
          <li>Lưu trữ khi không muốn phiên bản tiếp tục được chọn cho phân tích mới.</li>
        </ol>
      </HelpSection>

      <HelpSection title="Cách chuẩn bị bản nháp có thể phát hành">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Kiểm tra tên, mô tả và khoảng hiệu lực.</li>
          <li>Thêm các vấn đề chặn cần thiết.</li>
          <li>Thêm và bật ít nhất một quy tắc Trừ điểm.</li>
          <li>Kiểm tra ngưỡng điểm, mức tin cậy và giới hạn theo nhóm.</li>
          <li>Lưu bản nháp, sau đó tạo bản xem trước mới.</li>
          <li>Sửa các lỗi được liệt kê trong Điều kiện phát hành.</li>
        </ol>
      </HelpSection>

      <HelpSection title="Các loại quy tắc đang hỗ trợ">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Vấn đề chặn bắt buộc:</strong> tạo kết quả chặn khi điều kiện hard-rule được đáp
            ứng. Điểm số thấp không thay thế kết quả chặn.
          </li>
          <li>
            <strong>Trừ điểm:</strong> giảm điểm theo phát hiện hoặc mức tin cậy pin, trong giới hạn
            được cấu hình.
          </li>
          <li>
            <strong>Bằng chứng và khuyến nghị:</strong> giúp báo cáo giải thích lý do và dữ liệu
            nguồn của kết quả.
          </li>
        </ul>
      </HelpSection>

      <HelpSection title="Mã kỹ thuật và danh mục phát hiện">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Mã quy tắc được tự tạo khi thêm quy tắc và là định danh ổn định trong báo cáo. Không đổi
            mã chỉ để sửa nội dung hiển thị.
          </li>
          <li>
            Mã lý do giải thích kết quả do quy tắc tạo ra. Mã này độc lập với mã quy tắc và chỉ nằm
            trong phần Chi tiết kỹ thuật.
          </li>
          <li>
            Với bộ đánh giá Mã phát hiện, chỉ chọn từ danh mục do các bộ phân tích khu vực hạn chế,
            thời tiết và địa hình cung cấp. Quy tắc tính điểm không nhận các phát hiện đang chặn.
          </li>
          <li>
            Mã từ phiên bản cũ được giữ nguyên để tránh thay đổi bản nháp. Hãy xác minh contract
            trước khi bỏ mã cũ hoặc thay mã kỹ thuật.
          </li>
        </ul>
      </HelpSection>

      <HelpSection title="Vì sao nút Phát hành bị khóa?">
        <ul className="list-disc space-y-1 pl-5">
          <li>Chưa có quy tắc trừ điểm đang bật.</li>
          <li>Khoảng hiệu lực hoặc cấu hình quy tắc chưa hợp lệ.</li>
          <li>Có thay đổi trong form chưa được lưu.</li>
          <li>Chưa tạo bản xem trước, hoặc bản xem trước thuộc nội dung cũ.</li>
          <li>Máy chủ phát hiện lỗi cấu hình trong bản xem trước.</li>
        </ul>
      </HelpSection>

      <HelpSection title="Phát hành và lưu trữ ảnh hưởng thế nào?">
        <p>
          Phiên bản đã phát hành có thể được chọn cho các phân tích mới trong khoảng hiệu lực. Bản
          nháp không ảnh hưởng phân tích. Phiên bản đã phát hành là bất biến; hãy tạo phiên bản mới
          để thay đổi. Lưu trữ không phải xóa và không làm thay đổi báo cáo lịch sử.
        </p>
      </HelpSection>
    </>
  );
}
