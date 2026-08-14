# Flight Log and Analysis Linking

## 1. Mục đích

Nhật ký chuyến bay lưu dữ liệu thực tế và có thể liên kết với một kết quả phân tích của cùng Kế hoạch bay để so sánh. Việc liên kết là tùy chọn khi tạo bản nháp nhưng là điều kiện bắt buộc trước khi xác nhận nhật ký.

## 2. Data model

- `flight_logs.flight_plan_id` xác định Kế hoạch bay thuộc user.
- `flight_logs.analysis_id` là khóa ngoại nullable tới kết quả phân tích được chọn.
- `flight_logs.prediction_snapshot` lưu snapshot bất biến gồm analysis ID, route version, input hash, rule/formula version và các chỉ số dự đoán cần so sánh.
- Các trường actual trên `flight_logs` và mẫu GPS của CSV không bị thay đổi khi liên kết lại.
- `prediction_metrics` lưu predicted, actual, sai số tuyệt đối và sai số phần trăm theo từng metric.
- `validation_summary.mappingHistory` lưu lịch sử actor, thời điểm và mapping trước/sau cho thay đổi liên kết.

Schema hiện tại đã có đầy đủ quan hệ và snapshot nên thay đổi này không cần migration.

## 3. Manual-create flow

1. User chọn Kế hoạch bay thuộc quyền sở hữu của mình.
2. Frontend tải các kết quả phân tích bằng `GET /flight-plans/:id/analyses/options`.
3. Nếu có đúng một kết quả hợp lệ, selector tự chọn kết quả đó. Nếu có nhiều kết quả, user chọn rõ ràng.
4. User có thể để trống kết quả phân tích và lưu nhật ký ở trạng thái `INCOMPLETE`.
5. Khi có analysis hợp lệ, backend tạo prediction snapshot và tính các `PredictionMetric` từ dữ liệu thực tế đã nhập.

## 4. CSV-import flow

1. User chọn Kế hoạch bay, kết quả phân tích tùy chọn và tệp CSV.
2. UI hiển thị bước kiểm tra mapping, tên tệp và kích thước trước khi tạo nhật ký.
3. Sau xác nhận rõ ràng, tệp được đưa vào quarantine, quét bảo mật rồi mới parse/normalize.
4. `flightPlanId` và `analysisId` được lưu khi tạo record và giữ xuyên suốt scan/queue/processing.
5. Xử lý CSV chỉ cập nhật actual data và comparison; không tự động xác nhận nhật ký.

## 5. Analysis-selection rules

Một analysis chỉ có thể được chọn khi đồng thời thỏa mãn:

- Thuộc Kế hoạch bay và owner hiện tại.
- Có status `COMPLETED`.
- Có route version bằng route version hiện tại của Kế hoạch bay.
- Có đủ distance, duration, battery consumption và battery remaining dự đoán.

Backend thực hiện lại toàn bộ kiểm tra; frontend filter không phải ranh giới authorization. Không có fallback ngầm sang `readyAnalysisId` khi user không chọn analysis.

## 6. Route-version compatibility

Snapshot lưu route version tại thời điểm liên kết. Nếu route version của Kế hoạch bay thay đổi, nhật ký bị chặn xác nhận bằng `ANALYSIS_ROUTE_VERSION_MISMATCH`. User phải chọn một kết quả phân tích hoàn thành của route version hiện tại; hệ thống không âm thầm dùng kết quả cũ.

## 7. Confirmation eligibility

API detail trả về `confirmationEligibility` gồm `status`, `reasons` và `primaryReason`. `readyForConfirmation` được suy ra từ cùng kết quả này nên banner và nút xác nhận không thể dùng hai bộ quy tắc khác nhau.

| Eligibility code | Nội dung USER | CTA |
| ---------------- | ------------- | --- |
| `MISSING_ANALYSIS` | Chưa liên kết kết quả phân tích để so sánh. | Chọn kết quả phân tích |
| `ANALYSIS_ROUTE_VERSION_MISMATCH` | Kết quả đã chọn thuộc phiên bản lộ trình khác. | Chọn kết quả hiện hành |
| `MISSING_PREDICTED_DATA` | Kết quả đã chọn thiếu dữ liệu dự đoán cần thiết. | Chọn kết quả khác hoặc chạy lại phân tích |
| `CSV_SECURITY_SCAN_INCOMPLETE` | Tệp nguồn chưa hoàn tất quét bảo mật. | Chờ quét hoàn tất |
| `CSV_PROCESSING_INCOMPLETE` | Dữ liệu thực tế đang được xử lý. | Chờ xử lý hoàn tất |
| `GPS_ANOMALY_REVIEW_REQUIRED` | Dữ liệu GPS có cảnh báo cần xem xét. | Xem lại dữ liệu |
| `ACTUAL_DURATION_MISSING` | Thiếu thời lượng thực tế. | Bổ sung hoặc xử lý lại dữ liệu |
| `ACTUAL_DISTANCE_MISSING` | Thiếu quãng đường thực tế. | Bổ sung hoặc xử lý lại dữ liệu |
| `ACTUAL_BATTERY_MISSING` | Thiếu dữ liệu pin đầu/cuối. | Bổ sung hoặc xử lý lại dữ liệu |

## 8. Existing unlinked logs

Nhật ký `INCOMPLETE`, gồm cả log CSV đã xử lý, có thể thay đổi `flightPlanId` và `analysisId` bằng `PATCH /flight-logs/:id`. Backend khóa record trong transaction, kiểm tra ownership và analysis, cập nhật snapshot/metrics rồi lưu mapping history. Actual data, source file, scan result và processing result được giữ nguyên. Nhật ký `CONFIRMED` hoặc `INVALID` không thể thay đổi mapping.

## 9. Error/reason codes

- `FLIGHT_LOG_ANALYSIS_NOT_FOUND`: analysis không tồn tại hoặc không thuộc owner.
- `FLIGHT_LOG_ANALYSIS_PLAN_MISMATCH`: analysis không thuộc Kế hoạch bay đã chọn.
- `FLIGHT_LOG_ANALYSIS_NOT_COMPLETED`: analysis chưa hoàn thành.
- `FLIGHT_LOG_ANALYSIS_ROUTE_VERSION_MISMATCH`: route version không còn hiện hành.
- `FLIGHT_LOG_PREDICTION_DATA_INCOMPLETE`: analysis thiếu metric dự đoán có thể so sánh.
- `FLIGHT_LOG_STATUS_TRANSITION_INVALID`: trạng thái nhật ký không cho phép sửa mapping.

Frontend ánh xạ các code này thành thông báo và hành động tiếp theo, không hiển thị raw backend error.

## 10. Security và authorization

- Mọi truy vấn plan, analysis và Flight Log đều ràng buộc `owner_id` ở backend.
- Analysis ID từ client không được tin cậy và luôn được đối chiếu với plan, status, route version và predicted metrics.
- User không thể sửa source type, scan state, processing state, quality state hoặc actual data của CSV qua endpoint mapping.
- Không đưa object-storage reference, token hoặc credential vào response hay mapping history.

## 11. Tests

- API: ownership/listing options, selectable metadata, DTO allowlist, CSV reference validation, snapshot và metric calculation.
- Web: selector phụ thuộc plan, auto-select một option, clear stale selection, không có raw analysis ID, CSV preview, relink existing log và eligibility message.
- Validation đầy đủ dùng các lệnh format, lint, typecheck, test và build của workspace.

## 12. Manual QA

Manual QA cần kiểm tra manual create, CSV import, plan không có analysis, nhiều analysis, route mismatch, relink log cũ, confirm thành công, keyboard, 200% zoom và các viewport desktop/mobile. Chỉ ghi nhận pass sau khi chạy với API, MySQL, Redis, object storage và worker development thực tế.

## 13. Confirmed Template Usage

Phase 3C tái sử dụng đúng `FlightLogQualityStatus.CONFIRMED`; không thêm trạng thái hoặc action “mark template verified”. Template metric derive từ `FlightLog -> FlightPlan -> sourceTemplateId/sourceTemplateVersionId` và đếm `DISTINCT FlightPlan.id`, nên nhiều log confirmed của cùng plan chỉ đóng góp một. `INCOMPLETE`, `INVALID` và log đã archive không được tính.

Public Template DTO chỉ nhận aggregate `confirmedFlightCount`; không nhận owner của log, Flight Plan/Flight Log ID, telemetry, file hoặc analysis reference. Chỉ số là bằng chứng lịch sử có nhật ký được xác nhận trên SkyRoute, không phải chứng nhận an toàn/pháp lý và không ảnh hưởng analysis mới.
