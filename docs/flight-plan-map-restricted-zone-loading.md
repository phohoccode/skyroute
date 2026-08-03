# Flight Plan Restricted Zone Loading

## 1. Nguồn dữ liệu

Flight-plan map đọc các phiên bản Restricted Zone được phát hành qua endpoint authenticated:

```text
GET /restricted-zones/map?west&south&east&north&effectiveAt
```

Backend dùng `RestrictedZoneSpatialQueryService`, cùng lifecycle/effective/spatial predicates với analysis worker. Frontend không lọc draft, archive hoặc version history.

## 2. Viewport query

`RouteMap` đọc `map.getBounds()` sau khi style sẵn sàng và sau khi camera dừng. `RouteEditor` chuẩn hóa viewport rồi chỉ tạo query khi viewport đi ra ngoài vùng phủ đã tải thành công hoặc vùng phủ của request đang chờ. Không có API call trong MapLibre event handler; event chỉ báo viewport ổn định về parent.

## 3. Event kích hoạt fetch

- `style.load`: báo viewport đầu tiên ngay lập tức.
- `moveend`: schedule một lần báo viewport sau cửa sổ settle 250 ms.
- `move`, `zoom`, `render`, `sourcedata`, `styledata`: không kích hoạt fetch.
- Không đăng ký riêng `zoomend`, vì một zoom gesture đã phát `moveend`; đăng ký cả hai sẽ tạo query trùng.

250 ms chỉ coalesce các `moveend` sát nhau; nó không phải cơ chế chống request chính vì wheel/touchpad thực tế có thể phát các gesture cách nhau hơn 250 ms. Timer có một instance trong lifecycle effect và được clear khi reschedule/unmount. Vùng phủ có hysteresis ở phần tiếp theo mới ngăn các pan/zoom nhỏ tạo request mới.

Listener `moveend` được đăng ký một lần trên map instance. Handler reference được giữ để `map.off` cleanup chính xác; prop callback mới được đọc qua `latestPropsRef`, nên rerender và React Strict Mode không đăng ký listener mới.

## 4. BBox normalization

BBox viewport dùng grid 4 chữ số thập phân. Các cạnh min (`west`, `south`) dùng floor; các cạnh max (`east`, `north`) dùng ceil. Sau đó query bbox được mở rộng thêm 50% chiều rộng và chiều cao ở mỗi cạnh, làm tròn hướng ra ngoài và clamp theo giới hạn thế giới.

Ở xích đạo, một bước 0.0001 độ xấp xỉ 11 mét. Grid chỉ ổn định số học; tự nó không ngăn request khi gesture thật vượt một ô. RouteEditor lưu riêng `requestedCoverage` và `successfulCoverage`: viewport nằm trong một trong hai vùng này không tạo query mới. Chỉ response mới nhất và thành công mới thay `successfulCoverage`; lỗi hoặc abort giữ polygon và vùng phủ thành công gần nhất. Đổi `effectiveAt` vẫn tạo query mới dù bbox nằm trong coverage cũ.

Spatial query cuối cùng vẫn dùng `ST_Intersects`; coverage chỉ quyết định thời điểm fetch, không quyết định zone có hợp lệ hay không.

## 5. Query key

Query key chỉ chứa scalar ổn định:

```text
['restricted-zone-map', effectiveAt, west, south, east, north]
```

`effectiveAt` được tạo từ field `scheduledAt` bằng `localDateTimeToIso`; không có `new Date()` trong render/query key. Cùng planned time và cùng normalized bbox không tạo key mới. Đổi planned time tạo đúng một key mới sau rerender ổn định.

## 6. Cancellation và race condition

TanStack Query truyền `AbortSignal` vào `getRestrictedZoneMap`, API client truyền signal xuống `fetch`. Khi viewport B thay A, observer bỏ query A và signal A bị abort. Response A trả muộn chỉ cập nhật cache key A, không thể thay data đang quan sát ở key B.

RouteEditor đồng thời gắn sequence cho các request đã bắt đầu. Chỉ response mới nhất, chưa bị abort, được lưu làm dữ liệu hiển thị gần nhất. Guard này ngăn response A hoàn tất muộn thay dữ liệu fallback của response B.

Abort do viewport mới không được chuyển thành toast hoặc degraded state của key mới. Retry vẫn giới hạn như các query API khác; lỗi 401 không retry.

## 7. MapLibre source/layer lifecycle

Map instance chỉ được tạo lại khi style URL thay đổi hoặc người dùng chủ động retry lỗi khởi tạo. BBox, effective time, Restricted Zone response, waypoint và panel state không nằm trong dependency tạo map và không được dùng làm React `key`.

`style.load` đảm bảo source/layer tồn tại bằng `getSource/getLayer` trước khi add. Style reload gọi cùng hàm idempotent. Dữ liệu mới chỉ gọi:

```text
GeoJSONSource#setData()
```

Không remove/add source hoặc layer theo response. Effect zone data được tách khỏi effect selected route segment; thay waypoint không redraw Restricted Zone. `fitBounds` chỉ chạy khi người dùng chọn một zone mới, có guard theo selected zone ID, không chạy khi response map thay đổi.

## 8. Background refetch

Query dùng previous data trong lúc key mới đang pending. RouteEditor cũng giữ response thành công gần nhất để polygon không bị clear nếu background update thất bại. Data cũ chỉ là presentation fallback; UI chuyển sang degraded state và hiển thị thời điểm của data đang thấy.

Khi response mới nhất thành công, `dataVersion` từ backend là fingerprint của tập zone. RouteMap ghi nhớ fingerprint cuối đã áp dụng cho source chính và fingerprint kết hợp selection cho source đang chọn. Response khác bbox nhưng cùng `dataVersion` không gọi lại `setData`; style reload xóa fingerprint để dữ liệu được áp dụng đúng một lần vào source mới. Khi form/waypoint rerender nhưng zone data không đổi, collection và source update giữ ổn định.

## 9. Loading/error state

- Lần đầu chưa có data: `Đang tải khu vực hạn chế...` dưới bản đồ, không che basemap.
- Background fetch: giữ polygon và báo `Đang cập nhật khu vực hạn chế...`.
- Background error có data cũ: giữ polygon và báo đang hiển thị dữ liệu tải gần nhất.
- Initial error không có data: cảnh báo dữ liệu chưa đầy đủ và có nút `Thử lại`.
- Empty: xác nhận không có zone áp dụng trong viewport và planned time.

## 10. Cache policy

- `staleTime`: 30 giây.
- Không polling.
- Window focus/reconnect có thể refetch data stale nhưng không clear source.
- Query key tách theo expanded coverage bbox và effective time.
- Admin publish/archive invalidate prefix `['restricted-zone-map']` trong cùng QueryClient.
- Backend vẫn truy vấn MySQL Spatial; không thêm cache backend để che request storm frontend.

## 11. Testing

- `route-map.spec.tsx`: 30 `move` không báo viewport; 10 `moveend` trong settle window chỉ báo một lần; rerender/Strict Mode có một active listener; cùng fingerprint không `setData`; fingerprint mới cập nhật source; ResizeObserver chỉ resize khi kích thước thật đổi.
- `route-editor.spec.tsx`: pan nhỏ trong loaded/pending coverage không refetch; pan ra ngoài coverage tạo query mới; đổi effective time tạo query; request A bị abort khi B thay thế; A trả muộn không ghi đè B; lỗi background giữ zone và coverage cũ.
- `restricted-zone-map-api.spec.ts`: outward normalization, mở rộng coverage 50%, containment/clamp, stable query key và AbortSignal forwarding.
- `flight-plan-map-runtime.spec.ts`: Chrome thật, MapLibre thật và API/MySQL development thật; chạy A/B theo từng page mới, kiểm tra request/source/lifecycle/resize, route edit và create wizard mobile không auto-submit.

Validation ngày 2026-08-03 trước lần đo runtime cuối:

- Focused web tests: 3 file, 66 test pass.
- Admin Restricted Zone test: 11 test pass.
- API Restricted Zone test: 3 test pass.
- Full API suite: 113 file, 520 test pass.
- Full web suite: 71 file pass và 3 file fail ở các baseline ngoài phạm vi (`status-badge`, `file-upload-controls`, `flight-log-pages`); 476/479 test pass.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck` và `pnpm build`: pass.
- MySQL verifiers `verify:m6-analysis` và `verify:m12-restricted-zones`: pass.
- HTTP runtime: `/flight-plans/new` và `/health` trả 200.
- Kết quả full-suite ở trên là baseline trước thay đổi coverage/fingerprint; kết quả validation cuối được ghi ở mục 12.

## 12. Runtime evidence và performance

Playwright chạy Chrome hệ thống ở chế độ development với React Strict Mode, MapLibre thật, endpoint `/restricted-zones/map` thật và fixture MySQL được xóa theo ID sau test. Mỗi A/B mode mở một page mới để không tái sử dụng query cache hoặc map instance.

Lần đo trước coverage/fingerprint cho một chuỗi wheel/pan thông thường ghi nhận 7 request thành công, chỉ một `dataVersion`, nhưng source chính và source selection đều nhận 8 `setData` (initial empty + 7 response). `NO_API` loại toàn bộ request nhưng không giải thích `setData`; `NO_SET_DATA` vẫn còn 5 request. Điều này loại trừ giả thuyết remount/source teardown và chứng minh hai nguyên nhân độc lập: query coverage quá sát viewport và response cùng fingerprint vẫn được dựng/cập nhật lại.

Lần đo sau fix:

| Kịch bản Chrome thật | Request | Source chính `setData` | Map create/remove | Kết luận |
| --- | ---: | ---: | ---: | --- |
| Đứng yên 20 giây, pan nhỏ, wheel 3 giây, nút `+/-`, panel và resize | 1 | 2 | 1/0 | Chỉ initial request; từng pha sau đó tạo 0 request, 8 viewport event trong coverage bị bỏ qua |
| Thêm 4 lần zoom-out có chủ ý ra ngoài coverage | +3 (tổng 4) | 3 | 1/0 | Hai response trung gian cùng fingerprint bị skip; coverage cuối trả tập rỗng có fingerprint mới |
| `NO_API` | 0 | 1 | 1/0 | Map/layer vẫn ổn định khi tắt consumer API |
| `NO_SET_DATA` | 1 | 0 | 1/0 | Query không phụ thuộc source update |
| Ẩn zone hoặc ẩn overlay | 1 | 2 | 1/0 | Visibility không gây remount hay request storm |
| Create wizard 390×844 | 1 | 2 | 1/0 | Sang bước Route không submit plan, canvas vẫn cùng DOM node |
| Đổi `effectiveAt` một lần rồi trở lại Route | +1 | 2 trên map mới | 2/1 | Việc rời Route chủ động unmount map; effective time mới chỉ tạo một request và không submit plan |

React Strict Mode làm component lifecycle mount 2/unmount 1 trong development, nhưng trong suốt phiên pan/zoom MapLibre chỉ `create` 1, `remove` 0, có đúng 1 active viewport consumer và 1 active `moveend` listener. Không có `removeSource` hoặc `removeLayer`. Phiên resize ghi 3 `map.resize`: một lần khởi tạo và đúng hai lần cho hai kích thước viewport thật; ResizeObserver không lặp khi kích thước đứng yên.

Chrome E2E: 2/2 test pass. Video thành công của desktop/mobile, screenshot và HAR được lưu trong thư mục tạm; trace/video/HAR cũng được giữ khi test fail. Bốn frame cách nhau trong video desktop đều giữ nguyên canvas/basemap, không có overlay trắng hoặc map replacement. Không có page error hoặc HTTP/network error từ web/API. Console development có cảnh báo CSP `eval` của React và OpenFreeMap trả 404 cho hai glyph font; tile cũ bị `ERR_ABORTED` khi zoom. Đây là tài nguyên bên thứ ba và không liên quan request `/restricted-zones/map`; production không được nới CSP bằng `unsafe-eval`.

Playwright không mô phỏng trung thực touchpad phần cứng hoặc thao tác dock/undock DevTools. Hai thao tác này và browser zoom thủ công 200% vẫn cần QA có người dùng; kết quả trên không được mô tả là đã kiểm tra phần cứng đó.

Focused unit/component tests sau fix: 3 file, 70/70 test pass; API map test 3/3 pass. Full API suite pass 520/520. Full web suite pass 480/483; ba lỗi còn lại là baseline ngoài phạm vi ở `status-badge`, `file-upload-controls` và `flight-log-pages`, không nằm trong dependency graph của map và vẫn đúng cùng ba nhóm lỗi trước thay đổi này. `pnpm format`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck` và `pnpm build` pass. MySQL verifiers `verify:m6-analysis` và `verify:m12-restricted-zones` pass.

Expected lifecycle cho một mounted map:

```text
map creation: 1
moveend listener: 1
source/layer add: 1 per style lifecycle
waypoint-only update: 0 Restricted Zone setData
Restricted Zone fingerprint mới: 1 setData
Restricted Zone cùng fingerprint: 0 setData
```

## 13. Troubleshooting

- Request theo từng frame: kiểm tra không có listener `move`, `zoom` hoặc `render` gọi viewport callback.
- Nhiều request sau một wheel gesture: kiểm tra settle timer không bị tạo lại theo render và chỉ có một `moveend` listener.
- Query key đổi dù camera đứng yên: so sánh normalized bbox và `effectiveAt`; không thêm object/function/timestamp hiện tại vào key.
- Polygon nhấp nháy: kiểm tra source không nhận empty FeatureCollection trong `isFetching`, và zone data effect không phụ thuộc waypoint.
- Response cũ thắng response mới: kiểm tra signal được chuyển tới API client và component chỉ quan sát key mới nhất.
- Source/layer duplicate: kiểm tra `style.load` dùng `getSource/getLayer` guards và không add layer trong data effect.
- Camera/query loop: tìm `fitBounds/easeTo` trong data-response effect; Restricted Zone response không được tự thay camera.
- `.pbf canceled` khi pan/zoom thường là tile cũ bị MapLibre hủy; chỉ điều tra khi có bằng chứng liên quan request `/restricted-zones/map` hoặc lỗi render.
