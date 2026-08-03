# Restricted Zone Publication and Consumption

## 1. Mục đích

Tài liệu này mô tả cách một Khu vực hạn chế đi từ bản nháp do Admin quản lý đến dữ liệu được dùng trên bản đồ lập kế hoạch và trong phân tích chuyến bay. Backend là nguồn sự thật cho lifecycle, thời gian hiệu lực và spatial filtering; frontend không tự quyết định zone nào được áp dụng.

```text
Admin draft
→ publish
→ active Restricted Zone
→ RestrictedZoneSpatialQueryService
├─ USER map: GET /restricted-zones/map
└─ analysis worker: RestrictedZoneAnalysisProviderService
```

## 2. Draft/version lifecycle

Các phiên bản nằm trong cùng bảng `restricted_zones`. Geometry, source identity, source version, validity và lifecycle status thuộc từng record version.

| Trạng thái thật | USER map | Analysis mới |
| --- | --- | --- |
| `DRAFT` | Không | Không |
| `ACTIVE`, chưa đến hiệu lực | Có khi `effectiveAt` thuộc khoảng hiệu lực | Có khi thời gian chuyến bay thuộc khoảng hiệu lực |
| `ACTIVE`, đang hiệu lực | Có | Có |
| `ACTIVE`, đã hết hiệu lực | Không | Không |
| `ARCHIVED` | Không | Không |

Dự án không có enum `SUPERSEDED`. Với cùng `source_name` và `source_zone_id`, shared query chỉ lấy `MAX(source_version)` trong các phiên bản `ACTIVE` đang hiệu lực. Bản nháp phiên bản mới không thay thế bản active hiện tại.

## 3. Publish và active version

Admin tạo hoặc import zone dưới dạng `DRAFT`, kiểm tra preview rồi gọi publish. Publish cập nhật record thành `ACTIVE` và lưu `published_at`; không có auto-publish. Sau publish/archive, frontend cùng session invalidate `['restricted-zone-map']`. Tab USER khác sẽ refetch khi query stale hoặc khi cửa sổ được focus; map query có `staleTime` 30 giây và không cache vô hạn.

Admin detail giải thích rõ:

- Draft chưa xuất hiện trên map hoặc analysis.
- Active trong tương lai chỉ áp dụng từ thời điểm hiệu lực.
- Active hiện tại được dùng theo khoảng hiệu lực.
- Archived hoặc expired không còn dùng cho kế hoạch mới.

## 4. Effective time

Map và analysis cùng đánh giá một thời điểm bắt đầu chuyến bay:

```sql
valid_from <= effectiveAt
AND (valid_until IS NULL OR effectiveAt < valid_until)
```

Khoảng hiệu lực là nửa mở `[validFrom, validUntil)`. USER map gửi `effectiveAt` từ `scheduledAt` của form, không dùng thời gian hiện tại. Frontend chuyển local datetime thành ISO có offset/UTC bằng utility form hiện có; MySQL lưu `DATETIME(3)` theo convention của dự án.

## 5. Geometry/SRID

MySQL lưu `MULTIPOLYGON SRID 4326` và có spatial index. API dùng `ST_AsGeoJSON`, kiểm tra SRID bằng `ST_SRID`, rồi parse bằng converter GeoJSON dùng chung. Coordinate order là `[longitude, latitude]`. Polygon được chuẩn hóa thành MultiPolygon; tất cả polygon components và inner rings (holes) được giữ nguyên. API không trả WKT/WKB.

## 6. USER map query

Endpoint authenticated:

```text
GET /restricted-zones/map
  ?west=<longitude>
  &south=<latitude>
  &east=<longitude>
  &north=<latitude>
  &effectiveAt=<ISO datetime with offset>
```

Response:

```text
dataVersion
effectiveAt
generatedAt
zones[]:
  id, name, description, type, severity
  geometry, geometryHash, rowVersion
  source { name, zoneId, version, reference }
  sourceIssuedAt, fetchedAt, importedAt
  validity { from, until }
```

`id` là identity ổn định theo source family/version, không phải raw internal database ID. Endpoint không trả draft, archived record hoặc lịch sử version không còn là active version.

## 7. Spatial filtering

`RestrictedZoneSpatialQueryService` sở hữu cả lifecycle/effective predicates và MySQL Spatial SQL cho map lẫn analysis. Map query tạo viewport polygon từ `west/south/east/north`, dùng `MBRIntersects` để tận dụng spatial index rồi dùng `ST_Intersects` để kiểm tra chính xác. Vì vậy zone nằm trong, cắt mép hoặc bao phủ viewport đều được trả; centroid-only filtering không được dùng.

Analysis dùng cùng active/latest/effective predicates, MBR candidate filtering và exact segment geometry checks. Không fetch toàn bộ zone rồi lọc lifecycle ở frontend.

## 8. MapLibre source/layer

`RouteEditor` nhận bounds ngay tại MapLibre `style.load` và sau khi chuỗi `moveend` ổn định 250 ms. Viewport được chuẩn hóa hướng ra ngoài trên grid 4 chữ số thập phân, rồi query coverage được mở rộng 50% mỗi cạnh trước khi tạo TanStack Query key gồm `effectiveAt` và bốn cạnh. Pan/zoom nằm trong loaded hoặc pending coverage không tạo request. Query chỉ bắt đầu khi map có bounds và form có thời gian hợp lệ.

`RouteMap` dùng GeoJSON source `restricted-zone-analysis-zones`. Fill/outline layers phân loại theo enum backend thật:

- `PROHIBITED` → Cấm bay.
- `WARNING` → Cảnh báo.

Source được tạo lại khi style reload và gọi `setData` khi `dataVersion` thay đổi. Response khác bbox nhưng cùng fingerprint không cập nhật lại GeoJSON source; style reload reset fingerprint để source mới nhận data đúng một lần. Zone được render ngay cả khi chưa có waypoint hoặc analysis. Persisted analysis findings chỉ được merge vào cùng zone identity để hỗ trợ selection và finding context.

## 9. Analysis consistency

Map endpoint và `RestrictedZoneAnalysisProviderService` đều gọi `RestrictedZoneSpatialQueryService`; lifecycle SQL không được duplicate. Analysis persist source name, source zone ID, source version, geometry hash và freshness trong snapshot/finding. Historical report tiếp tục đọc snapshot của analysis cũ, trong khi map lập kế hoạch mới dùng active version hiện tại.

Verifier M6 chứng minh các zone analysis trả lại là thành viên của tập map zone tại cùng bbox/effective time. Verifier M12 chứng minh draft bị ẩn, publish xuất hiện, draft version mới chưa thay active, publish version mới thay version cũ, và archive làm map/analysis mới cùng loại bỏ.

## 10. Cache và invalidation

Backend hiện truy vấn MySQL trực tiếp cho từng bbox/effective time; không có Redis/materialized cache riêng cho endpoint map. `dataVersion` là SHA-256 của ordered zone identity/source version/row version và thay đổi khi tập dữ liệu hoặc version thay đổi.

Frontend query key:

```text
['restricted-zone-map', effectiveAt, west, south, east, north]
```

Pan/zoom chỉ tạo query khác khi viewport đi ra ngoài coverage; đổi thời gian luôn tạo query khác. Query giữ previous data trong lúc refetch để tránh nháy layer, hiển thị trạng thái đang cập nhật, abort request cũ và tự refetch stale data khi focus. Chỉ response mới nhất thành công thay loaded coverage. Publish/archive invalidate prefix `['restricted-zone-map']` trong cùng QueryClient.

## 11. Error/degraded state

Map phân biệt:

- Loading: `Đang tải khu vực hạn chế...`
- Refreshing: giữ polygon cũ và báo đang cập nhật.
- Empty: không có zone áp dụng trong viewport tại thời gian dự kiến.
- Error: báo dữ liệu chưa đầy đủ và cung cấp `Thử lại`.

Lỗi spatial/data được API map thành `503 RESTRICTED_ZONE_MAP_UNAVAILABLE`. Không trả raw SQL, geometry hoặc stack trace. Log chỉ gồm bbox, effective time, zone count, data version và duration; không log route đầy đủ hay credential.

## 12. Testing

Các lớp kiểm thử chính:

- `restricted-zone-map.spec.ts`: DTO, bbox, shared lifecycle SQL, SRID và holes.
- `restricted-zone-map-api.spec.ts`: query params, axis order, effective time và query key.
- `route-map.spec.tsx`: viewport events, MapLibre source/layers, `setData`, style reload và loading/empty/error/retry.
- `route-editor.spec.tsx`: query sau map ready, bbox/time, pan update, không duplicate cùng bounds và render trước analysis.
- `admin-restricted-zones.spec.tsx`: lifecycle copy và map cache invalidation.
- `verify:m6-analysis`: MySQL Spatial, validity/version và map-analysis shared set.
- `verify:m12-restricted-zones`: HTTP auth + draft/publish/version/archive + USER map + analysis query trên database tạm.

## 13. Manual QA

1. Mở draft Admin và xác nhận copy nói chưa áp dụng; USER map không thấy.
2. Preview/publish một fixture hợp lệ trong database kiểm thử cô lập.
3. Đặt `scheduledAt` nằm trong khoảng hiệu lực, pan map đến zone và kiểm tra network response/source/layer.
4. Đổi thời gian ra ngoài khoảng hiệu lực và xác nhận zone biến mất.
5. Kiểm tra Polygon, MultiPolygon và hole ở zoom gần/xa; pan ra ngoài rồi quay lại.
6. Tạo route cắt zone, chạy analysis và đối chiếu source/version của finding với map response.
7. Tạo/publish version mới và xác nhận chỉ version mới xuất hiện cho kế hoạch mới.
8. Archive active version và xác nhận map/analysis mới không dùng zone.
9. Kiểm tra 1440×900, 1280×720, 1024×768, 768×1024, 390×844 và 200% zoom.
10. Kiểm tra Console/Network không có duplicate source/layer, GeoJSON parse error hoặc request 4xx/5xx.

## 14. Troubleshooting

- Admin nhìn thấy record không có nghĩa USER được thấy. Kiểm tra `status`, `archived_at`, `valid_from`, `valid_until`, `published_at` và latest source version.
- `ACTIVE` chỉ là lifecycle state; một record có thể future-effective hoặc expired.
- Nếu legend có nhưng không có polygon, kiểm tra request `/restricted-zones/map`, `effectiveAt`, bbox và response `zones`; legend là UI tĩnh, không chứng minh data đã tải.
- Nếu API trả zone nhưng map trống, kiểm tra source `restricted-zone-analysis-zones`, layer filter `PROHIBITED/WARNING`, `setData`, style reload và coordinate order.
- Nếu map và analysis khác nhau, kiểm tra cả hai vẫn dùng `RestrictedZoneSpatialQueryService` và cùng planned time.
- Nếu publish chưa hiện trong cùng session, kiểm tra invalidation prefix và query fetch status. Với tab khác, focus lại tab hoặc chờ query stale; không cần restart frontend/backend.
