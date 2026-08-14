# SKYROUTE PROJECT CONSTITUTION

> Tài liệu nguyên tắc bắt buộc áp dụng cho toàn bộ quá trình thiết kế, phát triển, kiểm thử và vận hành SkyRoute. Khi có mâu thuẫn, `spec.md` quyết định phạm vi sản phẩm; file này quyết định cách triển khai.

## 1. Mục tiêu bất biến

SkyRoute là nền tảng hỗ trợ lập kế hoạch bay drone và đánh giá rủi ro trước chuyến bay. Hệ thống phải:

- hỗ trợ người dùng đánh giá quãng đường, thời gian, pin, thời tiết, địa hình và vùng hạn chế;
- giải thích rõ mọi blocker, cảnh báo, điểm trừ và mức tin cậy;
- lưu được snapshot đầu vào và kết quả để truy vết, so sánh với dữ liệu thực tế;
- không tự nhận là công cụ điều khiển drone, chứng nhận an toàn hoặc nguồn pháp lý tuyệt đối.

## 2. Nguyên tắc an toàn và trách nhiệm

1. Mọi kết quả pin, thời tiết, địa hình và Safety Score đều là ước tính hỗ trợ quyết định.
2. Trạng thái `BLOCKED` không được chuyển thành một điểm số thấp nhưng vẫn gợi ý có thể bay.
3. Không dùng AI hoặc mô hình học máy làm nguồn quyết định duy nhất cho an toàn hay tính hợp pháp.
4. Không khẳng định phát hiện đầy đủ chướng ngại vật, công trình mới, dây điện, cây hoặc vật thể di chuyển.
5. Khi dữ liệu thiếu, lỗi hoặc hết hạn, hệ thống phải hạ confidence và hiển thị rõ; tuyệt đối không tự đoán để tạo cảm giác chắc chắn.
6. Mọi báo cáo phải hiển thị nguồn dữ liệu, thời điểm lấy dữ liệu, rule version và giới hạn trách nhiệm phù hợp.

## 3. Phạm vi sản phẩm

### 3.1 MVP bắt buộc

- Authentication, hồ sơ và RBAC cho Guest, User/Pilot và Admin.
- Quản lý drone, model drone, pin và battery health.
- Flight Plan, Home Point, waypoint, lưu nháp, clone và trạng thái kế hoạch.
- Tính quãng đường, thời gian bay, hover và dự phòng.
- Dự đoán pin theo waypoint và khả năng quay về.
- Kiểm tra vùng hạn chế bằng spatial types/functions của MySQL 8.
- Weather snapshot theo vị trí và thời gian dự kiến.
- Safety Score rule-based, findings, confidence và Risk Report.
- Flight Log nhập tay hoặc CSV ở mức đơn giản; predicted vs actual.
- Admin quản lý user, drone model, vùng hạn chế, safety rule và audit log.

### 3.2 Không tự ý đưa vào MVP

- Điều khiển drone trực tiếp hoặc tích hợp DJI SDK/telemetry.
- Tối ưu route tự động nâng cao.
- Community, marketplace, like/comment.
- 3D simulation chính xác cao.
- Tổ chức, đội bay, SSO hoặc 2FA nếu chưa hoàn thành phạm vi MVP.

Mọi phần ngoài MVP chỉ được triển khai sau khi các tiêu chí nghiệm thu MVP đã đạt, trừ khi có phê duyệt change management rõ ràng và tài liệu canonical được cập nhật trước khi code. Flight Plan Template Core Phase 1A/1B, Advanced Discovery Phase 2A, Personal Library Phase 2B, Metrics & UX Hardening Phase 2C, Template Points of Interest Phase 3A, Template Media Phase 3B, Confirmed Flight Usage Phase 3C, Rating Model & Eligibility Phase 4A, Template Reviews Phase 4B và Report + Admin Moderation Phase 4C là các ngoại lệ Giai đoạn 2 đã được phê duyệt. Phase 3C chỉ derive số Flight Plan có provenance Template và có ít nhất một Flight Log ở trạng thái xác nhận canonical. Phase 4A chỉ cho phép user đã persist Flight Plan từ Template gửi một rating 1-5 sao cho Template, có provenance version và aggregate không danh tính. Phase 4B cho phép rating đủ điều kiện có tối đa một nhận xét plain text công khai; nhận xét kế thừa version từ rating và badge chuyến bay được derive theo exact version, không phải chứng nhận danh tính hoặc an toàn. Phase 4C cho phép authenticated user báo cáo Template/Review công khai và chỉ Admin thực hiện moderation có audit; report chỉ là tín hiệu, không được tự động ẩn nội dung hoặc thay đổi rating, metrics hay kết quả an toàn. Các chỉ số và nội dung cộng đồng này không được ảnh hưởng Restricted Zones, weather, Safety Rules, Drone/Battery validation hoặc Analysis mới. Video, POI-specific media, creator reply, helpful vote, appeal, notification, recommendation và các tương tác social/community khác vẫn ngoài phạm vi.

## 4. Kiến trúc và công nghệ bắt buộc

- Frontend: Next.js, React và TypeScript strict.
- UI: Tailwind CSS và shadcn/ui; MapLibre GL cho bản đồ.
- Form: React Hook Form và Zod.
- Server state: TanStack Query.
- Backend: NestJS theo module nghiệp vụ.
- Database: MySQL 8 với InnoDB và spatial types/functions; TypeORM dùng driver `mysql2`.
- Background jobs/cache: Redis và BullMQ khi tác vụ đủ nặng hoặc phụ thuộc dịch vụ ngoài.
- Realtime progress: ưu tiên SSE cho MVP; chỉ dùng Socket.IO khi có nhu cầu hai chiều thực sự.
- Storage: S3-compatible object storage cho CSV/log/file import.
- Deployment: Docker; môi trường phát triển và production phải có cấu hình tách biệt.

Không thay đổi stack cốt lõi nếu chưa có ADR nêu rõ bối cảnh, phương án, quyết định và hệ quả.

## 5. Nguyên tắc domain và dữ liệu

1. Domain logic phải nằm ở backend/service, không đặt quy tắc an toàn quan trọng chỉ ở UI.
2. User chỉ đọc/sửa dữ liệu thuộc sở hữu của mình; Admin route và API phải kiểm tra quyền server-side.
3. Không xóa cứng dữ liệu đã được tham chiếu bởi analysis/report/audit; dùng archive, soft delete hoặc version.
4. `FlightAnalysis` là snapshot bất biến, gắn `inputHash`, `routeVersion`, `ruleVersion`, provider và thời điểm lấy dữ liệu.
5. Mỗi thay đổi ảnh hưởng route hoặc thông số phân tích phải tăng `routeVersion` hoặc làm report cũ thành `outdated`.
6. Waypoint phải có thứ tự duy nhất trong một Flight Plan và tọa độ hợp lệ.
7. Restricted Zone và route geometry phải dùng kiểu không gian MySQL 8 với SRID 4326, không dùng khoảng cách pixel trên bản đồ.
8. Safety Rule khi publish phải tạo version mới; không sửa lịch sử của report đã tồn tại.
9. Admin action nhạy cảm bắt buộc ghi Audit Log với actor, action, entity, before, after và timestamp.
10. Không lưu mật khẩu dạng rõ; refresh token phải có khả năng thu hồi.

## 6. Quy tắc trạng thái Flight Plan

Các trạng thái hợp lệ:

- `DRAFT`
- `ANALYZING`
- `ANALYZED`
- `ANALYSIS_FAILED`
- `READY`
- `COMPLETED`
- `CANCELLED`

Quy tắc:

- Chỉ được chuyển sang `READY` khi không có blocker và dữ liệu bắt buộc còn hiệu lực.
- Sửa route sau khi phân tích phải đưa plan về trạng thái cần đánh giá lại hoặc đánh dấu analysis cũ `outdated`.
- `COMPLETED` không quay lại `READY`; chỉ được clone thành plan mới nếu cần tái sử dụng.
- Chuyển trạng thái phải được kiểm tra ở backend và có test.

## 7. Quy tắc tính toán và Risk Engine

1. Distance/time phải được tính theo tọa độ địa lý hoặc spatial functions của MySQL 8.
2. Tốc độ waypoint không vượt giới hạn model drone.
3. Dự đoán pin phải trả về khoảng dự đoán, reserve, confidence và công thức/version hệ số.
4. Hard rules chạy trước scoring rules.
5. Mỗi finding phải có `code`, severity, message, nguồn, vị trí/segment liên quan và recommendation.
6. Safety Score không được che giấu blocker.
7. Weather snapshot hết hạn không được tái sử dụng như dữ liệu hiện hành.
8. Provider timeout phải có timeout, retry có kiểm soát và fallback “thiếu dữ liệu”.
9. Flight log bất thường hoặc chất lượng thấp không được tự động dùng để hiệu chỉnh model.

## 8. Quy tắc API và validation

- API phải có DTO/schema rõ, validation ở boundary và lỗi chuẩn hóa.
- Không tin dữ liệu từ client, kể cả role, ownerId, routeVersion hoặc score.
- Mọi mutation phải kiểm tra authentication, authorization và ownership.
- API tạo analysis phải snapshot đầu vào trước khi enqueue job.
- Các mutation cập nhật waypoint nên dùng transaction và optimistic concurrency/version check.
- Upload CSV phải kiểm tra MIME, kích thước, schema, số dòng, nội dung bất thường và quyền sở hữu.
- Không trả stack trace, secret hoặc thông tin nội bộ ra client.

## 9. Quy tắc UI/UX

1. Flight Planner dùng mô hình map-first; bản đồ là vùng làm việc chính.
2. Desktop là trải nghiệm chính; tablet hỗ trợ đầy đủ; mobile ưu tiên xem report và chỉnh sửa cơ bản.
3. Không dùng màu làm tín hiệu duy nhất; luôn có icon, label và nội dung.
4. Trạng thái `BLOCKED`, `WARNING`, `READY` phải nổi bật hơn con số Safety Score.
5. Phải có loading, empty, error, offline/provider unavailable, unsaved và outdated states.
6. Không để panel che nội dung quan trọng; drawer phải đóng/mở được và giữ trạng thái.
7. Form có label, mô tả, validation inline và focus state rõ.
8. Component phải tái sử dụng; không sao chép UI tùy tiện giữa các trang.
9. Không lạm dụng gradient, glassmorphism, animation hoặc card lồng card khiến giao diện “giống AI”.
10. Accessibility cơ bản là điều kiện hoàn thành, không phải phần bổ sung.

## 10. Quy tắc code

- TypeScript strict; không dùng `any` trừ khi có comment giải thích và phạm vi cô lập.
- Tên biến, type, function và module dùng tiếng Anh; nội dung UI có thể dùng tiếng Việt.
- Module hóa theo domain, không tạo “utils” hoặc “services” khổng lồ.
- Function ưu tiên nhỏ, thuần và dễ test; tách I/O khỏi calculation engine.
- Không duplicate business rule ở nhiều nơi; dùng shared schema/type khi phù hợp.
- Không hard-code threshold, provider key hoặc rule weight trong UI.
- Mọi migration phải có rollback strategy hoặc hướng xử lý dữ liệu rõ.
- Không commit secret, file `.env`, credential hoặc dữ liệu người dùng thật.

## 11. Kiểm thử bắt buộc

- Unit test cho distance/time, battery prediction, safety rules và state transition.
- Integration test cho MySQL 8 spatial intersection/distance và database constraints.
- API integration test cho RBAC, ownership, versioning và error handling.
- E2E tối thiểu: đăng nhập → tạo drone/pin → tạo plan → đặt waypoint → analyze → xem report.
- E2E quyền: User không truy cập Admin và không sửa plan của user khác.
- Test provider unavailable, stale weather, invalid geometry, insufficient battery và restricted zone blocker.

Không coi task hoàn thành nếu lint, type-check hoặc test liên quan thất bại.

## 12. Observability và vận hành

- Structured logs có request/job correlation ID.
- Theo dõi API latency, queue backlog, provider error, analysis duration và failure rate.
- Không log access token, refresh token, password, secret hoặc payload nhạy cảm.
- Job phải idempotent hoặc có cơ chế chống chạy trùng.
- Mọi lỗi provider phải phân biệt được lỗi tạm thời và lỗi dữ liệu.

## 13. Definition of Done

Một task chỉ được đánh dấu hoàn thành khi:

- đáp ứng đúng `spec.md`, `plan.md` và acceptance criteria liên quan;
- backend đã kiểm tra quyền và validation;
- có loading/error/empty state nếu task có UI;
- có test cho logic quan trọng và trường hợp lỗi;
- lint, type-check và test liên quan đều pass;
- không làm thay đổi ngoài phạm vi task;
- tài liệu/API/schema được cập nhật khi hành vi thay đổi;
- không tạo debt nghiêm trọng hoặc TODO mơ hồ để che phần chưa làm.

## 14. Quản lý thay đổi

- Thay đổi phạm vi sản phẩm: cập nhật `spec.md` trước.
- Thay đổi kiến trúc/công nghệ: tạo ADR và cập nhật `plan.md`.
- Thay đổi task: cập nhật `tasks.md`, giữ liên kết tới requirement/acceptance criteria.
- Khi tài liệu mâu thuẫn: dừng triển khai phần mâu thuẫn, ưu tiên an toàn và phạm vi MVP đã được xác định.
