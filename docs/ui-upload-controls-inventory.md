# Inventory tải lên và nhập tệp

> Audit cập nhật ngày 02/08/2026. Inventory bao gồm mọi native file input, drag/drop và workflow đọc
> hoặc upload tệp trong frontend.

| Route/component | Loại tệp | Kích thước tối đa | Cách xử lý | Drag/drop | Validation nội dung | Shared component |
| --- | --- | ---: | --- | --- | --- | --- |
| `/flight-logs` · `CsvUploadForm` | CSV `.csv` | Từ `GET /flight-logs/csv-schema` (mặc định backend 1 MB theo env hiện tại) | Giữ trong form, upload multipart khi submit | Có | Backend sniff MIME/content, schema/header/row và malware scan | `FileDropzone` |
| `/admin/restricted-zones` · `RestrictedZoneImportDialog` | GeoJSON `.geojson`, `.json` | 2 MB | Parse local → backend preview → explicit commit | Có | JSON parse local; backend validate geometry/import contract | `FileDropzone` |
| Restricted Zone create/edit · `RestrictedZoneMapEditor` | GeoJSON `.geojson`, `.json` | 2 MB | Parse/validate local → thay geometry draft; không submit | Có | Polygon/MultiPolygon, ring, hole, bounds và complexity | `FileDropzone` |
| `/admin/drone-models` · bulk import | JSON dán vào textarea | Không áp dụng | Parse textarea → preview → explicit create | Không | Zod/feature schema và backend DTO | Không dùng file picker theo contract hiện tại |

## Tổng hợp

- Ba workflow chọn tệp dùng cùng `FileDropzone`.
- Toàn source chỉ có một native `<input type="file">`, nằm trong shared primitive.
- Không còn `FileUploadButton`, `SelectedFileSummary` hoặc custom drag handler ở feature.
- Không có upload ảnh, attachment hoặc tài liệu khác trong phạm vi sản phẩm hiện tại.
- CSV là upload backend; hai GeoJSON flow là local import/preview. Không luồng nào tự submit khi chọn
  tệp.
- CSV security lifecycle sau upload vẫn gồm quarantine, scan và processing; dropzone không tuyên bố
  file an toàn chỉ từ client validation.

## Ngoại lệ

Bulk Drone Model JSON giữ textarea vì nghiệp vụ hiện tại là dán JSON và preview. Không thêm file
picker chỉ để đồng nhất hình thức khi product contract chưa yêu cầu chọn tệp.
