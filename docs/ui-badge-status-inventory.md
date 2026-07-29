# Inventory badge và trạng thái

> Audit ngày 29/07/2026. Source-of-truth được đối chiếu từ DTO/type frontend và enum backend; không thay đổi enum hoặc API contract.

| Domain | Enum/value | Nhãn hiện tại | Màu hiện tại | Icon | Ý nghĩa nghiệp vụ | Variant đề xuất | Vấn đề |
| --- | --- | --- | --- | --- | --- | --- | --- |
| User lifecycle | `ACTIVE` | Đang hoạt động | Emerald trong Admin | Không | Tài khoản sử dụng bình thường | success | Mapping hardcode trong Admin |
| User lifecycle | `LOCKED` | Đã khóa | Orange trong Admin | Không | Không thể truy cập | danger | Warning color chưa đủ mạnh |
| User lifecycle | `ARCHIVED` | Đã lưu trữ | Muted | Không | Không còn hoạt động | inactive | Chưa dùng shared token |
| Role | `ADMIN`, `USER` | Quản trị viên, Người dùng | Text thuần | Không | Quyền, không phải health | info, neutral | Chưa trình bày nhất quán |
| Admin lifecycle | `DRAFT` | Bản nháp | Amber | Không | Chưa phát hành | neutral | Đang bị hiểu như warning |
| Admin lifecycle | `ACTIVE`, `PUBLISHED` | Đang hoạt động, Đã phát hành | Emerald | Không | Version hiện hành | success | Mapping lặp theo feature |
| Admin lifecycle | `ARCHIVED` | Đã lưu trữ | Muted | Không | Version ngừng sử dụng | inactive | Chưa có icon/text rule chung |
| Restricted Zone type | `PROHIBITED` | Cấm bay | Text thuần/raw ở một số view | Không | Cấm tuyệt đối | critical | Type và severity đang gộp thành text |
| Restricted Zone type | `WARNING` | Cảnh báo | Text thuần/raw ở một số view | Không | Vùng cần chú ý | warning | Không phân biệt trực quan với prohibited |
| Restricted Zone severity | `INFO`, `WARNING`, `CRITICAL` | Thông tin, Cảnh báo, Nghiêm trọng | Text thuần | Không | Mức tác động | info, warning, critical | Chưa có badge ở list/detail |
| Safety Rule lifecycle | `DRAFT`, `PUBLISHED`, `ARCHIVED` | Bản nháp, Đã phát hành, Đã lưu trữ | Admin badge | Không | Vòng đời rule set | neutral, success, inactive | Dùng presenter lifecycle tổng quát hardcode |
| Safety Rule severity | `INFO`, `WARNING`, `CRITICAL` | Thông tin, Cảnh báo, Nghiêm trọng | Text thuần | Không | Mức rule/finding | info, warning, critical | Lifecycle và severity chưa tách presentation |
| Flight Plan | `DRAFT` | Bản nháp | Muted cho mọi status | Không | Chưa phân tích | neutral | Mọi plan status dùng cùng màu |
| Flight Plan | `ANALYZING` | Đang phân tích | Muted | Không | Đang chạy | progress | Không phản ánh tiến trình |
| Flight Plan | `ANALYZED` | Đã phân tích | Muted | Không | Có kết quả, chưa đồng nghĩa ready | info | Không được dùng success |
| Flight Plan | `ANALYSIS_FAILED` | Phân tích thất bại | Muted | Không | Phân tích lỗi | danger | Không thể hiện lỗi |
| Flight Plan | `READY`, `COMPLETED` | Sẵn sàng, Hoàn thành | Muted | Không | Đã đạt điều kiện / hoàn thành | success | Không phân biệt positive result |
| Flight Plan | `CANCELLED` | Đã hủy | Muted | Không | Không tiếp tục | inactive | Chưa có semantic variant |
| Analysis | `QUEUED`, `RUNNING` | Đang chờ xử lý, Đang xử lý | Text thuần | Spinner ở panel | Đang chờ/đang chạy | progress | Chưa dùng badge mapping |
| Analysis | `COMPLETED`, `FAILED` | Hoàn thành, Thất bại | Text thuần | Không | Kết quả job | success, danger | Không nhất quán với plan |
| Readiness | `READY`, `READY_CANDIDATE` | Sẵn sàng, Có thể sẵn sàng | Text đậm | Không | Kết quả readiness | success, info | Thiếu disclaimer context trong badge |
| Readiness | `WARNING`, `BLOCKED` | Cảnh báo, Bị chặn | Text đậm | Không | Cần review / hard blocker | warning, critical | Blocker chưa có critical presentation |
| Readiness | `NOT_ANALYZED`, `STALE`, `STALE_INPUT` | Chưa phân tích, Đã cũ, Dữ liệu đầu vào đã cũ | Text thuần | Không | Không đủ/cũ | neutral, warning | Chưa có badge ở report/dashboard |
| Finding | blocker, `INFO`, `WARNING`, `CRITICAL` | Vấn đề chặn / enum label | Text trong heading | Không | Finding theo mức tác động | critical, info, warning, critical | Blocker và severity chưa dùng shared mapping |
| Data freshness | `FRESH`, `STALE`, `OUTDATED_PROVIDER_DATA`, `UNKNOWN`, `UNAVAILABLE` | Nhãn tiếng Việt | Text thuần | Không | Độ mới/khả dụng nguồn | success, warning, neutral | Chưa có semantic presentation |
| Flight Log quality | `CONFIRMED`, `INCOMPLETE`, `INVALID` | Đã xác nhận, Chưa hoàn chỉnh, Không hợp lệ | Muted cho mọi status | Không | Chất lượng log | success, warning, danger | Ba ý nghĩa đối lập cùng màu |
| Flight Log processing | `VALIDATED`, `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `ENQUEUE_FAILED` | Nhãn riêng trong list | Muted/text thuần | Không | Pipeline xử lý | info, progress, success, danger | Mapping cục bộ, chưa semantic |
| Malware scan | `LEGACY_TRUSTED`, `QUARANTINED`, `SCAN_QUEUED`, `SCANNING`, `CLEAN`, `INFECTED`, `SCAN_FAILED` | Nhãn riêng trong list | Muted/text thuần | Shield ở detail | Lifecycle bảo mật | inactive, warning, progress, success, critical, danger | Critical và clean hiện không phân biệt màu |
| Flight Log source | `MANUAL`, `CSV_UPLOAD` | Thủ công, Tải lên CSV | Muted | Không | Metadata nguồn | neutral, info | Không phải health/result |
| Metric result | `CALCULATED`, `FAILED`, `UNAVAILABLE`, `UNDEFINED_PERCENTAGE` | Nhãn tiếng Việt | Text thuần | Không | Kết quả metric | success, danger, inactive, warning | Chưa dùng badge ở bảng detail |
| Provider health | `UP`, `DEGRADED`, `DOWN`, `UNKNOWN` | Hoạt động, Suy giảm, Không khả dụng, Chưa xác định | Chỉ màu chữ hardcode | Có | Health dependency | success, warning, critical, neutral | Chỉ dựa một phần vào màu; không có badge tokens |
| Readiness health | `READY`, `NOT_READY` | Sẵn sàng, Chưa sẵn sàng | Text thuần | Không | Sức khỏe tổng thể | success, critical | Presenter hiện chuyển gián tiếp sang UP/DOWN |
| Queue health | `UP`, `DOWN`; count waiting/active/delayed/failed | Hoạt động, Không khả dụng | Provider status | Có | Health hàng đợi | success, critical | Count state chỉ là text trong table |
| Operational alert | severity `INFO`, `WARNING`, `CRITICAL`; state `ACTIVE`, `RESOLVED` | Nhãn severity/state | State text thuần | Không | Severity quyết định mức chính | info, warning, critical; resolved inactive/success | ACTIVE có thể bị hiểu là tích cực |
| Audit outcome | `SUCCEEDED`, `FAILED`, `DENIED` | Thành công, Thất bại, Bị từ chối | Text thuần | Không | Kết quả audit | success, danger, warning | Action và outcome chưa tách presentation |
| Dashboard alert | `BLOCKING`, `WARNING`, `INFO` | Chặn, Cảnh báo, Thông tin | Background card theo semantic token | Có | Cảnh báo workspace | critical, warning, info | Severity label chưa dùng shared badge |

## Tổng hợp baseline

- 13 domain presentation, 70 enum/value hoặc trạng thái tổng hợp được audit.
- 4 presenter badge/status cục bộ: Admin lifecycle, Flight Plan, Flight Log và Provider health.
- 29 vị trí đại diện đang render badge, severity label hoặc status text trong list/detail/card/report/map/operations.
- 7 nhóm hardcoded status color/class cần loại bỏ hoặc chuyển vào shared semantic system; class màu không phải status không thuộc phạm vi thay máy móc.
- Map Restricted Zone đã có pattern và text legend, nhưng severity label tại popup/list/detail chưa dùng cùng presentation mapper.
- Không có badge library ngoài project; shared foundation sẽ dùng React, Tailwind và Lucide hiện có.

## Checklist sau migration

- [x] Mọi badge trong phạm vi audit đi qua shared `StatusBadge` và domain presentation mapper.
- [x] Không render raw enum cho unknown; fallback là `Chưa xác định`/neutral.
- [x] Lifecycle, severity, readiness và source metadata được tách đúng nghĩa.
- [x] Light/dark tokens, icon decorative, visible text và reduced motion được cấu hình.
- [x] Static/runtime verifier và representative tests được bổ sung.

## Kết quả sau migration

- 8 semantic variants và 24 light/dark design tokens được quản lý tập trung.
- 10 file shared/domain presentation bao phủ 70 trạng thái baseline và 15 trạng thái provider/weather/terrain phát hiện thêm khi audit sâu.
- Admin lifecycle, effective window và severity được hiển thị thành các badge riêng.
- Restricted Zone dùng cùng mapping type/severity trong list, detail, analysis result và map legend/popup.
- Flight Plan, readiness, findings, report applicability, provider freshness và analysis progress có mapping riêng.
- Flight Log quality, source, processing, malware scan và metric result không còn dùng badge muted cục bộ.
- Provider/readiness/queue/operational alert và Audit outcome dùng semantic variant theo ý nghĩa nghiệp vụ.
- Ba hardcoded color còn trong static allowlist đều là landing brand text, redaction warning panel hoặc form validation feedback; không phải status badge.
