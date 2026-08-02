# SkyRoute UI Copy and Plain-Language Audit

## 1. Mục tiêu

Chuẩn hóa nội dung giao diện SkyRoute thành tiếng Việt tự nhiên, ngắn và có hướng xử lý rõ. Audit giữ nguyên nghiệp vụ, API contract, validation rules, state machine và các giới hạn an toàn trong `constitution.md`.

## 2. Phạm vi

Đã đọc và đối chiếu public/auth routes, workspace, Flight Planner, analysis/report, drone/pin, Flight Logs, account, Admin và shared UI. Backend chỉ được đọc để xác minh error code, reason code, lifecycle và dữ liệu nào được phép trình bày.

Baseline kỹ thuật:

- Branch `main`, HEAD `7ba132f`; worktree sạch trước audit.
- Frontend có 158 file TypeScript/CSS trong phạm vi visual verifier và 62 file test web.
- UI đã có glossary, typed status presentations và language verifier; chưa có gate riêng cho plain-language/implementation detail.

## 3. Nguyên tắc văn phong

- Dùng câu chủ động, mỗi câu một ý chính.
- Nói rõ hành động tiếp theo khi hệ thống biết cách khắc phục.
- Dùng “bạn” khi cần chỉ rõ trách nhiệm; bỏ chủ ngữ nếu câu tự nhiên hơn.
- Không lặp tiêu đề trong mô tả.
- Không dùng “vui lòng” khi câu mệnh lệnh trực tiếp đã đủ lịch sự.
- Không gọi một quá trình là queue, worker, job, mutation hoặc snapshot trong USER UI.
- Không mô tả trạng thái `READY` hay điểm số như bảo đảm an toàn hoặc cho phép pháp lý.

## 4. Thuật ngữ được phép

Giữ các thuật ngữ người dùng cần để hoàn thành nghiệp vụ: SkyRoute, drone, pin, kế hoạch bay, điểm xuất phát, điểm hành trình, lộ trình, độ cao, tốc độ, thời gian bay treo, pin dự phòng, khu vực hạn chế, thời tiết, địa hình, phân tích chuyến bay, báo cáo an toàn, điểm an toàn, vấn đề chặn, mức tin cậy, CSV và GeoJSON.

Admin có thể thấy phiên bản, mã định danh, mã quy tắc, revision và nguồn dữ liệu khi cần quản trị lịch sử. Operations có thể thấy provider, queue counts, dead-letter và correlation/request ID khi được gắn nhãn rõ.

## 5. Thuật ngữ không nên xuất hiện ở USER UI

- `snapshot`, `payload`, `endpoint`, `DTO`, `schema`, `mutation`.
- `worker`, `queue`, `job`, `processor`, `BullMQ`, `Redis`.
- `route version`, `provenance`, `idempotency`, `optimistic concurrency`.
- `MVP`, raw enum và raw error/reason code.
- “nhà cung cấp” khi người dùng chỉ cần biết dữ liệu có mới và dùng được hay không; tên nguồn vẫn giữ ở phần nguồn dữ liệu.

## 6. Quy chuẩn button

Button dùng động từ và đối tượng khi cần: `Lưu kế hoạch`, `Bắt đầu phân tích`, `Thử phân tích lại`, `Chọn tệp CSV`, `Lưu trữ drone`. Không dùng nhãn chung như `Xử lý`, `Thực hiện` hoặc `Đồng ý` nếu dialog chưa nêu rõ hành động.

## 7. Quy chuẩn label/helper/placeholder

- Label nêu dữ liệu cần nhập; đơn vị nằm trong label khi có.
- Placeholder chỉ minh họa định dạng, không thay label.
- Helper text chỉ giải thích tác động hoặc giới hạn khó đoán.
- Không đưa công thức, version nội bộ hoặc toàn bộ validation schema vào helper text.

## 8. Quy chuẩn validation và error

Validation nói trực tiếp điều kiện cần sửa, ví dụ `Nhập tên kế hoạch bay` hoặc `Kinh độ phải nằm trong khoảng -180 đến 180`. Error mapping dùng stable code, không render raw backend message. Khi biết cách xử lý, câu lỗi phải kèm hành động; khi không biết nguyên nhân, dùng fallback trung lập và không tự bịa.

## 9. Quy chuẩn loading/empty/success

- Loading nêu rõ dữ liệu hoặc thao tác đang chờ.
- Empty state nêu nội dung chưa có và cách bắt đầu.
- Success ngắn, cụ thể, không dùng câu chung “thao tác thành công”.
- Network/server error phân biệt khi có bằng chứng và cung cấp `Thử lại` hoặc hướng đăng nhập lại.

## 10. Quy chuẩn trạng thái

Raw enum chỉ tồn tại trong contract/type. Presentation map cung cấp nhãn tiếng Việt và status badge có text. Các nhãn cần ưu tiên ý nghĩa người dùng: `QUEUED` là `Đang chờ phân tích`, `STALE_INPUT` là `Kế hoạch đã thay đổi`, `ENQUEUE_FAILED` là `Chưa thể bắt đầu xử lý`.

## 11. Public và Authentication

Landing phải giải thích sản phẩm bằng kết quả người dùng nhận được, không bằng kiến trúc snapshot/version. Auth copy tập trung vào đăng nhập, tài khoản và cách xử lý lỗi; không lặp disclaimer kỹ thuật.

## 12. Flight Planning

Wizard và editor dùng các thuật ngữ điểm xuất phát, điểm hành trình, lộ trình đã lưu và thay đổi chưa lưu. Route calculation chỉ nêu giả định ảnh hưởng kết quả; không đưa calculation version hoặc nhãn MVP vào vùng thao tác chính.

## 13. Analysis và Report

Người dùng cần biết đang kiểm tra gì, kết quả có còn áp dụng không và phải làm gì tiếp. Không giải thích queue/worker/job/SSE. Report vẫn giữ nguồn, thời điểm, rule version và disclaimer theo constitution nhưng đặt metadata kỹ thuật ở khu vực chi tiết.

## 14. Drone và Battery

Giữ `drone`, `pin`, `mAh`, `m/s` và sức khỏe pin. Nguồn cấu hình của user hiển thị `Thông số do bạn nhập`; không hiển thị raw `USER_PROVIDED_CONFIGURATION`.

## 15. Flight Logs

USER UI gọi dữ liệu đã lưu là `dữ liệu dự đoán` hoặc `kết quả dự đoán đã lưu`, không gọi là snapshot. Trạng thái quét nêu tệp đang chờ/đang quét/không đạt; không mô tả hàng đợi hoặc bộ phân tích CSV.

## 16. Account

Copy hồ sơ, đổi mật khẩu và session invalidation giữ hướng dẫn đăng nhập lại. Lỗi tài khoản locked/archived không tiết lộ chính sách nội bộ.

## 17. Admin

Admin được xem lifecycle, version, revision, audit diff và reason code khi cần. Form và confirmation vẫn dùng tiếng Việt tự nhiên; không dùng `validation` nếu có thể nói `lỗi trong quy tắc`.

## 18. Operations

Operations được giữ thuật ngữ kỹ thuật cần chẩn đoán, nhưng label phải chỉ rõ đó là hàng đợi phân tích, lỗi xử lý, nhà cung cấp dữ liệu hoặc request ID. Không đưa copy Operations sang workspace USER.

## 19. Accessibility Copy

Giữ accessible name cụ thể cho icon buttons, dialog title/description, progress label và live regions. Rút ngắn câu không được làm mất đối tượng của hành động. Validation summary dùng `Hãy kiểm tra các mục sau` thay cho câu hành chính dài.

## 20. Nội dung đã sửa

### Inventory trước chỉnh sửa

| ID | Route/component | Text hiện tại | Vấn đề | Người dùng cần hiểu gì | Text đề xuất | Ưu tiên |
| --- | --- | --- | --- | --- | --- | --- |
| COPY-001 | Landing metadata | Không gian lập kế hoạch và hỗ trợ quyết định... có thể truy vết | Giống đặc tả | Sản phẩm giúp lập kế hoạch và xem rủi ro | Lập kế hoạch và xem các yếu tố ảnh hưởng trước chuyến bay | P2 |
| COPY-002 | Landing capability | snapshot nhà cung cấp, phiên bản quy tắc, nguồn gốc đầu vào | Lộ implementation | Có thể xem lại dữ liệu và kết quả cũ | Lưu dữ liệu và kết quả từng lần phân tích để xem lại | P1 |
| COPY-003 | Landing workflow | Tạo snapshot có phiên bản... | Lộ implementation | Phân tích dùng lộ trình đã lưu | Dùng lộ trình đã lưu để đánh giá pin, thời tiết, địa hình và khu vực hạn chế | P1 |
| COPY-004 | Landing workflow | Trạng thái READY không bao giờ được mặc định | Raw enum, câu máy móc | SkyRoute không tự quyết định kế hoạch sẵn sàng | SkyRoute không tự đánh dấu kế hoạch là Sẵn sàng | P1 |
| COPY-005 | Auth brand panel | Đánh giá có thể truy vết | Trừu tượng | Kết quả nêu rõ cảnh báo và nguồn | Kết quả có giải thích rõ | P2 |
| COPY-006 | Dashboard error | Hệ thống không hiển thị dữ liệu thay thế | Implementation detail | Dữ liệu chưa tải được và có thể thử lại | Hãy thử lại để xem dữ liệu mới nhất | P1 |
| COPY-007 | Dashboard empty | Dữ liệu hiện tại trong không gian làm việc không cần xử lý | Câu AI/chung chung | Không có cảnh báo cần xử lý | Bạn chưa có cảnh báo nào cần xử lý | P2 |
| COPY-008 | Dashboard drone card | active battery/batteries | Tiếng Anh | Số pin đang hoạt động | `{n} pin đang hoạt động` | P1 |
| COPY-009 | Dashboard alert | Kế hoạch sắp tới chưa READY | Raw enum | Kế hoạch chưa ở trạng thái sẵn sàng | Kế hoạch sắp tới chưa sẵn sàng | P1 |
| COPY-010 | Drones header | Quản lý drone và pin được sử dụng cho các kế hoạch bay | Bị động | Trang quản lý dữ liệu dùng khi lập kế hoạch | Quản lý drone và pin dùng cho kế hoạch bay | P2 |
| COPY-011 | Drone source | Do người dùng cung cấp | Xa cách vai trò | Đây là thông số chính bạn đã nhập | Thông số do bạn nhập | P2 |
| COPY-012 | Shared validation | Vui lòng kiểm tra các mục sau trước khi tiếp tục | Trang trọng/dài | Có lỗi cần sửa | Hãy kiểm tra các mục sau | P2 |
| COPY-013 | Flight Plan API config error | API ứng dụng chưa được cấu hình | Lộ hạ tầng | SkyRoute thiếu cấu hình và cần Admin hỗ trợ | SkyRoute chưa được cấu hình đầy đủ. Hãy liên hệ quản trị viên | P1 |
| COPY-014 | Analysis panel | Đóng bảng này không hủy tác vụ đang chạy | Lộ thuật ngữ task/job | Có thể đóng mà phân tích vẫn tiếp tục | Bạn có thể đóng bảng; quá trình phân tích vẫn tiếp tục | P1 |
| COPY-015 | Analysis submit | Vui lòng giữ nguyên lộ trình trong giây lát | Trang trọng, thiếu ranh giới | Không sửa trong lúc gửi yêu cầu | Không chỉnh sửa lộ trình cho đến khi yêu cầu được gửi | P2 |
| COPY-016 | Analysis polling | Mất kết nối cập nhật trực tiếp. Đang đồng bộ... | Kỹ thuật | SkyRoute vẫn kiểm tra định kỳ | Không nhận được cập nhật trực tiếp. SkyRoute đang kiểm tra định kỳ | P1 |
| COPY-017 | Analysis outdated | Đã lỗi thời: kết quả này dùng phiên bản lộ trình N | Lộ version | Kết quả thuộc lộ trình cũ | Kết quả này thuộc lộ trình cũ. Hãy lưu và phân tích lại | P1 |
| COPY-018 | Analysis dialog | Phiên bản lộ trình N | Metadata kỹ thuật nổi bật | Bảng dùng lộ trình đã lưu | Phân tích lộ trình đã lưu | P2 |
| COPY-019 | Analysis failure | Không thể đưa phân tích vào hàng đợi | Lộ queue | Dịch vụ chưa tiếp nhận yêu cầu | Dịch vụ phân tích chưa tiếp nhận yêu cầu. Hãy thử lại sau | P1 |
| COPY-020 | Analysis failure | Dữ liệu đầu vào của tác vụ phân tích không còn hợp lệ | Lộ job/input jargon | Kế hoạch đã đổi hoặc thiếu dữ liệu | Kiểm tra kế hoạch đã lưu rồi phân tích lại | P1 |
| COPY-021 | Route calculation | đã lỗi thời cho đến khi lưu thay đổi cục bộ | Dịch máy/kỹ thuật | Phải lưu để tính lại | Lộ trình đã thay đổi. Hãy lưu để cập nhật các chỉ số | P1 |
| COPY-022 | Route calculation | phiên bản hiện tại của kế hoạch | Version dư thừa | Chỉ số dùng lần lưu gần nhất | Các chỉ số dùng lộ trình bạn đã lưu gần nhất | P2 |
| COPY-023 | Route calculation note | Phiên bản... phép tính MVP hiện tại | Lộ version/MVP | Giả định return speed và reserve | Tốc độ quay về... Thời gian dự phòng chưa được tính | P1 |
| COPY-024 | Flight Logs list | Có snapshot dự đoán | Lộ snapshot | Log có dữ liệu dự đoán để so sánh | Có dữ liệu dự đoán | P1 |
| COPY-025 | Flight Logs header | snapshot dự đoán bất biến | Lộ implementation | So sánh thực tế với dự đoán đã lưu | So sánh chuyến bay thực tế với kết quả dự đoán đã lưu | P1 |
| COPY-026 | Malware scan | hàng đợi quét/bộ phân tích CSV | Lộ implementation | Tệp đang chờ quét hoặc xử lý | Tệp đang chờ quét / đang quét và chưa được xử lý | P1 |
| COPY-027 | Flight Log status | Không thể xếp hàng | Lộ queue, mơ hồ | Chưa thể bắt đầu xử lý | Chưa thể bắt đầu xử lý | P1 |
| COPY-028 | Weather sample | Dữ liệu cache đã cũ | Lộ cache | Dữ liệu dự phòng đã cũ | Dữ liệu dự phòng đã cũ | P1 |
| COPY-029 | Weather disclaimer | MVP này không đánh giá... | Lộ phạm vi kỹ thuật | Kết quả chưa kiểm tra giới hạn nhiệt độ drone | Kết quả này chưa đánh giá giới hạn nhiệt độ vận hành của drone | P1 |
| COPY-030 | Terrain disclaimer | quy ước độ cao MVP hiện tại | Lộ MVP/implementation | Cách hiểu khoảng hở ước tính | Khoảng hở được ước tính từ lộ trình, điểm xuất phát và dữ liệu địa hình | P1 |
| COPY-031 | Admin model/version | không thay đổi tham chiếu lịch sử | Thuật ngữ kỹ thuật | Báo cáo cũ không đổi | không làm thay đổi các báo cáo cũ | P2 |
| COPY-032 | Admin rule error | lỗi validation | Lẫn tiếng Anh | Có lỗi trong nội dung quy tắc | Hãy sửa các lỗi trong quy tắc an toàn rồi thử lại | P2 |

### Kết quả thực hiện

- Đã xử lý đủ 32/32 mục trong inventory trên tại public, auth, workspace, flight planning, flight logs và admin.
- Đã thay các câu mang tính đặc tả hoặc lộ implementation bằng hướng dẫn ngắn, nêu rõ trạng thái và hành động tiếp theo.
- Đã giữ nguyên disclaimer an toàn, reason code, nguồn dữ liệu và version ở các vùng report/admin cần truy vết.
- Đã chuẩn hóa validation và error copy nhưng không đổi API contract, nghiệp vụ, route hay trạng thái domain.
- Đã mở rộng verifier để chặn các cụm từ cũ quay lại source và production output; các ngoại lệ kỹ thuật hợp lệ vẫn được ghi rõ trong verifier.

## 21. Nội dung giữ nguyên và lý do

| Nội dung | Lý do |
| --- | --- |
| Drone, pin, kế hoạch bay, điểm hành trình | Thuật ngữ nghiệp vụ cốt lõi, đã thống nhất trong glossary |
| CSV, GeoJSON, Email | Định dạng/thuật ngữ phổ biến và cần cho thao tác |
| Điểm an toàn, vấn đề chặn, mức tin cậy | Cần để người dùng hiểu báo cáo và quyết định |
| Nguồn dữ liệu, thời điểm cập nhật, rule version trong report/admin detail | Bắt buộc để truy vết theo constitution; đặt ở vùng chi tiết |
| Queue/provider/request ID trong Admin Operations | Cần cho vai trò vận hành kỹ thuật, không dùng ở USER UI |
| Disclaimer tại landing/report | Ngăn tuyên bố quá mức về an toàn và pháp lý |

## 22. Nội dung còn cần quyết định nghiệp vụ

- Tên gọi chính thức cho Operations console chưa có route UI đầy đủ; không mở rộng trong audit copy.
- UI cập nhật hồ sơ chưa tồn tại dù backend có contract; audit không tạo tính năng mới.
- Không thêm forgot/reset password vì spec/backend hiện không có contract hoàn chỉnh.
- Không ẩn rule version hoặc source metadata khỏi report nếu constitution yêu cầu truy vết.

## 23. Tests và validation

| Kiểm tra | Kết quả |
| --- | --- |
| `pnpm format` | Pass |
| `pnpm format:check` | Pass |
| `pnpm lint` | Pass, không có warning |
| `pnpm typecheck` | Pass cho API và web |
| `pnpm --filter @skyroute/web test` | Pass: 62 test files, 315 tests |
| `pnpm --filter @skyroute/web verify:ui-language-vi` | Pass: 157 source files, 0 source violations, 0 production violations, 10 smoke checks, 17 documented exceptions |
| `pnpm --filter @skyroute/web build` | Pass: Next.js production build và 18 static pages |
| HTTP smoke tại `localhost:3000` | Pass: 15 route public, auth, workspace và admin đều trả HTTP 200 |

QA bằng trình duyệt thực tế chưa thể thực hiện vì môi trường không có browser session khả dụng. Do đó chưa xác nhận trực tiếp phần responsive, zoom 200%, keyboard focus, screen reader, drawer/dialog interaction hoặc nội dung sau khi đăng nhập với vai trò USER/ADMIN. Các unit/integration test hiện có đã bao phủ semantic heading/label, auth boundary, navigation, responsive classes và các component thuộc public/auth/workspace/admin; kết quả này không được coi là thay thế manual accessibility QA.
