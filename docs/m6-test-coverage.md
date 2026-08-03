# M6 Test Coverage

Tài liệu này ghi nhận coverage có chủ đích cho milestone M6 Restricted Zones. Các bài kiểm tra được giữ gần implementation; verifier runtime dùng MySQL 8 thật khi hạ tầng development khả dụng.

| Hành vi M6 | Kiểm tra | Cách xác minh | Trạng thái | Giới hạn |
| --- | --- | --- | --- | --- |
| Schema `MULTIPOLYGON SRID 4326`, spatial index, source/version | `restricted-zone-schema.spec.ts`, `verify:m6-foundation` | TypeORM metadata, migration và MySQL information schema | Có | Verifier cần MySQL đang chạy |
| Geometry import hợp lệ, polygon/multipolygon và holes | `restricted-zone-geometry.spec.ts`, `restricted-zone-import.service.spec.ts`, `restricted-zone-geojson.spec.ts` | Validate GeoJSON, WKT SRID 4326 và GeoJSON API | Có | Không nhận geometry ngoài phạm vi MultiPolygon |
| Geometry không hợp lệ | `restricted-zone-geometry.spec.ts`, `restricted-zone-geojson.spec.ts` | Reject ring hở, tọa độ ngoài phạm vi, JSON không hợp lệ | Có | MySQL vẫn là lớp kiểm tra cuối cùng |
| Validity `[validFrom, validUntil)` | `verify:m6-analysis` | `validFrom` đúng thời điểm active, `validUntil` đúng thời điểm inactive | Có | Cần MySQL 8 |
| Phiên bản numeric và tách source name | `restricted-zone-import.service.spec.ts`, `verify:m6-analysis` | Unique source/name/id/version; max version là số | Có | Không suy diễn version theo string |
| Intersection, hole, multipolygon và Return to Home | `verify:m6-analysis` | MySQL `ST_Intersects` trên các segment outbound/return | Có | Cần MySQL 8 |
| Distance below/exact/above threshold | `verify:m6-analysis` | Chính sách hiện tại là `<= RESTRICTED_ZONE_WARNING_DISTANCE_METERS` | Có | Threshold được cấu hình, không hard-code UI |
| Persist finding/source/freshness và transaction rollback | `restricted-zone-analysis-output-schema.spec.ts`, `verify:m6-analysis` | Finding key, source metadata, snapshot và rollback failure path | Có | Queue verifier chạy tách Redis khi cần |
| API đọc zone lịch sử theo ownership | `restricted-zone-analysis-read.service.spec.ts` | Owner nhận MultiPolygon và finding context; cross-owner là 404 | Có | HTTP bootstrap end-to-end được kiểm bằng API unit/service contract |
| USER map theo bbox + planned time | `restricted-zone-map.spec.ts`, `verify:m12-restricted-zones` | Auth, lifecycle, latest version, effective time, MBR + exact intersection và GeoJSON | Có | Endpoint dùng shared spatial query với analysis |
| Không lộ WKB/WKT/raw snapshot | `restricted-zone-analysis-read.service.spec.ts`, `restricted-zone-geojson.spec.ts` | API mapper chỉ trả GeoJSON và field an toàn | Có | Không trả raw SQL hoặc internal database id |
| MapLibre source/layer ổn định và cleanup | `route-map.spec.tsx` | Một map, source `setData`, layer zone trước route, dispose unmount | Có | Test dùng MapLibre mock thay vì canvas trình duyệt thật |
| Polygon, legend/pattern, selected route segment | `restricted-zone-map.spec.ts`, `route-map.spec.tsx` | Feature MultiPolygon, Return to Home segment, layer zone và selected source | Có | Browser canvas pattern fallback sang outline/label nếu unavailable |
| Detail, finding-to-map selection, loading/error/empty/outdated/dirty | `restricted-zone-results.tsx`, `route-editor.spec.tsx` và review component | Nút finding giữ key ổn định; UI có retry và trạng thái rõ | Có | Không có browser controller tự động trong CI hiện tại |
| Query viewport/time, pan và cache key | `restricted-zone-map-api.spec.ts`, `route-editor.spec.tsx`, `route-map.spec.tsx` | Query chỉ chạy sau map ready, giữ axis order, không duplicate cùng bounds | Có | `staleTime` 30 giây; publish/archive invalidate prefix trong cùng session |

## Runtime Verifier

- `pnpm verify:m6-foundation`: migration/schema/import/seed với MySQL 8.
- `pnpm verify:m6-analysis`: MySQL Spatial cho geometry, validity, version, intersection, proximity, hole/multipolygon, Return to Home, transaction và immutable output.
- `pnpm verify:m12-restricted-zones`: lifecycle HTTP cô lập từ draft/publish/version/archive đến USER map và shared analysis query.
- Các verifier không xóa volume hạ tầng. Khi Redis dùng chung với API worker, verifier queue được chạy với Redis cô lập để tránh consumer ngoài repository.

## Manual Browser Scope

MapLibre có test component với mock. Việc kiểm tra trực quan tile/base-map, canvas hatch image và thao tác click trực tiếp trong browser cần môi trường browser controller hoặc kiểm tra thủ công khi dev server đang chạy. Đây không thay thế các assertion API/MySQL ở trên.
