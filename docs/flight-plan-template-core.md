# Flight Plan Template Core

## Phạm vi được phê duyệt

Phase 1A cung cấp template riêng tư. Phase 1B bổ sung publish/unpublish và public discovery có kiểm soát. Đây là hạng mục Giai đoạn 2 được phê duyệt độc lập với M15. Marketplace và mọi tương tác social/community vẫn ngoài phạm vi.

## Lifecycle

- `DRAFT`: riêng tư; owner xem, sửa metadata, dùng và publish.
- `PUBLISHED`: mọi user đã đăng nhập có thể discover, xem và dùng; chỉ owner được sửa metadata, unpublish hoặc archive.
- `HIDDEN`: dành cho cơ chế vận hành tương lai; Phase 1B không cung cấp action UI/API cho user chuyển vào trạng thái này.
- `ARCHIVED`: owner-only, chỉ đọc; không được discover hoặc dùng.

Publish yêu cầu xác nhận rõ rằng tên, mô tả và route snapshot sẽ được chia sẻ cho người dùng SkyRoute khác. Unpublish ngắt quyền truy cập mới của non-owner nhưng không thay đổi Flight Plan đã tạo trước đó.

## Snapshot và provenance

`FlightPlanTemplate` giữ metadata/lifecycle và trỏ tới `currentVersionId`. `FlightPlanTemplateVersion` cùng waypoint con là snapshot bất biến. Phase 1B tạo version 1 khi lưu template và không cung cấp chỉnh route hoặc lịch sử version trong UI.

Version chỉ chứa reserve và route fields cần tái tạo plan: thứ tự, vị trí, loại waypoint, độ cao, tốc độ và hover. Không lưu drone, battery, scheduled time, analysis, weather, terrain, restricted-zone result, Safety Score, report, flight log hoặc ghi chú riêng.

Flight Plan tạo từ template lưu `sourceTemplateId` và `sourceTemplateVersionId`. Người dùng luôn chọn thiết bị/thời gian hiện hành và phải chạy analysis mới.

Một drone chỉ dùng được cho Flight Plan khi cấu hình tùy chỉnh có `maxSpeedMps` dương hợp lệ, hoặc cấu hình chuẩn tham chiếu Drone Model đang `ACTIVE`, chưa archive và có `maxSpeedMps` dương hợp lệ. `UserDrone` đang `ACTIVE` không tự động làm cho Drone Model đã archive trở nên hợp lệ. Cùng resolver canonical này được dùng cho inventory presentation, tạo route thường, dùng template và analysis; backend luôn fail-closed bằng `DRONE_SPECIFICATION_UNAVAILABLE` nếu trạng thái thay đổi giữa lúc chọn và submit.

## Authorization và privacy

| Hành động | Owner | Non-owner |
|---|---|---|
| Xem DRAFT | Có | Không |
| Xem PUBLISHED | Có | Có |
| Sửa metadata | Có, trừ ARCHIVED | Không |
| Publish/unpublish/archive | Có theo transition | Không |
| Dùng template | DRAFT/PUBLISHED | Chỉ PUBLISHED |

Public DTO trả attribution presentation tối thiểu dưới dạng `author: { displayName }`, lấy từ owner hiện tại và dùng fallback `Người dùng SkyRoute` khi identity không còn khả dụng. DTO không trả `sourceFlightPlanId`, owner ID/email, role, profile riêng tư, device data, session data hoặc analysis output. Template private của user khác được che bằng not found. Backend là nơi quyết định quyền; frontend chỉ ẩn action để cải thiện UX.

## API contract

- `POST /flight-plan-templates`: tạo DRAFT version 1 từ Flight Plan của owner.
- `GET /flight-plan-templates`: list public PUBLISHED.
- `GET /flight-plan-templates/mine`: list riêng của owner.
- `GET /flight-plan-templates/:id`: detail theo permission.
- `PATCH /flight-plan-templates/:id`: owner cập nhật name/description.
- `POST /flight-plan-templates/:id/publish`: owner publish DRAFT.
- `POST /flight-plan-templates/:id/unpublish`: owner đưa PUBLISHED về DRAFT.
- `POST /flight-plan-templates/:id/archive`: owner archive DRAFT/PUBLISHED.
- `POST /flight-plan-templates/:id/use`: tạo DRAFT plan từ current version theo permission; body nhận `name`, `userDroneId`, `batteryId`, `scheduledAt`, `reservePercent?`, `waypoints?`. Route mặc định lấy từ Template Version; mọi operational selection được resolve theo principal hiện tại và không lấy từ source plan/author.
- `GET /drones`: ngoài cấu hình presentation, mỗi owned active drone trả `flightPlanSpecification`. Trạng thái `available: true` có maximum speed/source canonical; `available: false` có reason public-safe để UI ngăn lựa chọn không hợp lệ sớm. Field này không thay thế validation khi submit.

List hỗ trợ `page`, `pageSize`, `search`; response dùng pagination envelope hiện có. Public list và detail dùng cùng contract `author.displayName`; backend join owner theo query template và chỉ chọn identity presentation cần thiết, không phát sinh user request theo từng item. Lifecycle conflict trả API error chuẩn, không trả raw database error.

## Migration và tương thích ngược

Migration Phase 1B không sửa migration đã chạy. Mọi template Phase 1A được backfill thành `DRAFT`, version 1; waypoint cũ được copy sang version waypoint và `currentVersionId` được đặt sau khi dữ liệu hợp lệ. Không template nào tự publish. Flight Plan cũ có provenance version nullable và giữ nguyên hành vi.

## Frontend UX

`/flight-plan-templates` có “Khám phá” và “Mẫu của tôi”. Public/mine query keys tách biệt; cache riêng tư, gồm drone và battery inventory, bị xóa khi session đổi. Card Khám phá và detail công khai hiển thị `Bởi {author.displayName}` từ response template; không suy ra tác giả từ current user và không tạo link profile. Tab Mẫu của tôi không lặp attribution. Detail công khai hiển thị route chỉ đọc, disclaimer rằng template chỉ là điểm bắt đầu và cần chọn thiết bị/thời gian, kiểm tra route và phân tích lại. Owner có action metadata/publish/unpublish/archive với confirmation và submit lock. Wizard giữ route preview nhưng disable drone thiếu specification, giải thích hành động cập nhật/chọn drone khác và ánh xạ `DRONE_SPECIFICATION_UNAVAILABLE` về field drone mà không hiển thị raw backend error.

## Acceptance criteria

1. DRAFT không xuất hiện hoặc truy cập được bởi non-owner.
2. PUBLISHED xuất hiện trong discovery và dùng được bởi user khác nhưng không mutation được.
3. Unpublish/archive thu hồi quyền truy cập mới của non-owner.
4. Route version không đổi khi plan nguồn hoặc metadata thay đổi.
5. Plan tạo từ template ghi đúng template/version, dùng device/time của user và không sao chép analysis.
6. Public response không rò dữ liệu riêng.
7. Migration/backfill, backend/frontend tests, E2E hai tài khoản, lint, type-check và build đều pass.
8. Public list/detail hiển thị đúng owner display name qua allowlisted author DTO, có fallback an toàn và không rò email/internal user ID.

## Phase 2A — Advanced Discovery

Phase 2A mở rộng riêng tab Khám phá, không thay lifecycle/version/use contract Phase 1B. Public query hỗ trợ `q`, category, numeric distance/duration ranges, `NEWEST|MOST_USED` và offset pagination. Search location chỉ dùng metadata đã persist; list request không gọi geocoder.

Template category dùng taxonomy `SCENIC`, `COASTAL`, `MOUNTAIN`, `URBAN`, `OTHER`. Immutable version giữ route distance, mission duration, waypoint count, centroid và bounds tính từ snapshot. Location label/locality/region là nullable, được reverse-geocode best-effort từ centroid khi create/publish; provider lỗi không chặn và template cũ không bị gán location giả.

Public summary DTO đủ cho card/map nhưng không chứa full waypoint. `MOST_USED` đếm Flight Plan đã tạo thật qua `sourceTemplateId`; `MOST_SAVED`, Save/Unsave và Personal Library được hoãn tới Phase 2B vì chưa có persistence.

Frontend giữ discovery state trong URL, debounce/cancel stale query, giữ previous data và dùng MapLibre như visualization supplemental. Map không query theo pan/zoom; card list luôn là đường truy cập đầy đủ cho keyboard/screen reader.

## Phase 2B — Personal Library

Phase 2B tách ba nguồn rõ ràng: “Mẫu của tôi” theo `ownerId`, “Đã lưu” theo `saved_flight_plan_templates`, “Đã sử dụng” derive từ Flight Plan đã persist có provenance. Save là bookmark/favorite duy nhất, unique `(userId, templateId)`, idempotent và chỉ áp dụng cho template `PUBLISHED` của người khác. Relation được giữ qua unpublish/archive nhưng active Saved chỉ expose template còn public. `saveCount`, `savedByCurrentUser` và `MOST_SAVED` dùng aggregate thật, không request theo card.

Used không có table/click tracking. Mở hoặc hủy wizard không tính; tạo Flight Plan thành công mới tính. List group theo template, trả lần dùng gần nhất, số lần dùng và plan/version thuộc current user. Khi template không còn public, API chỉ trả unavailable historical record và dữ liệu plan thuộc user, không bypass current template privacy. Flight Plan archive vẫn giữ usage history vì provenance record còn tồn tại.

Route update tạo immutable pending version từ Flight Plan nguồn thuộc owner. `pendingVersionId` tối đa một/template; public luôn đọc `currentVersionId` cho đến khi owner preview và xác nhận publish. Publish đổi current pointer atomically, clear pending, giữ template public, giữ mọi version cũ và Flight Plan provenance. Metadata edit không tạo version; discard chỉ xóa pending chưa public.

API Phase 2B bổ sung Save/Unsave explicit, Saved/Used pagination và owner-only version create/list/preview/publish/discard. UI dùng semantic URL tabs `discover|mine|saved|used`, bookmark action, states riêng và owner version panel; account change xóa private cache. Rating, review, media, verified flight, recommendation và social/community vẫn ngoài phạm vi.

### Bằng chứng Phase 2B

- Migration `AddFlightPlanTemplatePersonalLibrary1784556000000` đã chạy trên MySQL development; `migration:show` xác nhận đã áp dụng và `migration:check` không còn pending.
- Verifier runtime dùng database tạm biệt lập và hai tài khoản xác nhận Save idempotent, `MOST_SAVED`, Saved/Used privacy, metadata không tạo version, one-pending concurrency, publish V2, provenance V1/V2 và unpublish/unsave. Database và rate-limit keys tạm được dọn sau mỗi lần chạy.
- `pnpm verify:m18-personal-library` pass `33` API tests, runtime verifier và `43` web focused tests. Full suite pass `582` API tests và `613` web tests.
- Browser backend không khả dụng trong phiên triển khai nên manual browser QA không chạy; component tests bao phủ URL tabs, keyboard/accessibility states và responsive structure. Các verifier language/motion/dialog vẫn fail đúng baseline ngoài phạm vi M18; visual consistency, internal-code và form-validation pass.

## Phase 2C — Metrics & UX Hardening

`saveCount` là số relation Save hiện tồn tại. `useCount` là số Flight Plan đã persist với provenance của template; mở hoặc hủy wizard, sửa plan, analysis và publish version không tăng count. Flight Plan archived vẫn được tính khi record còn tồn tại. Cả hai count là template-level và không reset khi unpublish/archive hoặc current version đổi.

Backend aggregate trực tiếp từ `saved_flight_plan_templates` và `flight_plans`, không giữ counter hoặc bảng tracking thứ hai. Summary/detail dùng cùng `useCount`, `saveCount`, `savedByCurrentUser`, `usedByCurrentUser`; public API không expose user identities phía sau aggregate.

Frontend tập trung query keys và invalidation theo mutation. Vì public summary chứa current-user flags, Template cache là auth-sensitive và bị xóa khi session đổi. Previous data chỉ được giữ giữa query cùng tab/shape. Discovery/Mine/Saved dùng shared card/metric presentation; Used giữ historical user-specific presentation. Empty, filtered-empty, error, loading và background-fetch là các state khác nhau.

Phase 2C không thêm schema, dependency, environment hoặc feature xã hội. Rating/review/media/verified flight/recommendation tiếp tục deferred tới review gate riêng.

Implementation, cache matrix, runtime three-account evidence và validation record được lưu tại `docs/m19-template-metrics-ux-hardening.md`.

## Phase 3A — Template Points of Interest / Điểm nổi bật

POI là metadata nội dung tùy chọn gắn trực tiếp với `FlightPlanTemplateVersionWaypoint`, không phải địa điểm toàn cục hoặc waypoint thứ hai. Taxonomy canonical gồm `VIDEO`, `PHOTO`, `SCENIC`; presentation dùng “Điểm quay”, “Điểm chụp ảnh”, “Điểm ngắm cảnh”. Một POI có title bắt buộc, description plain text tùy chọn; waypoint không nổi bật có `poi = null`. `hoverSeconds` hiện có vẫn là thông số route operational nên Phase 3A không thêm field hover trùng nghĩa.

Chỉ pending version của owner được update/clear POI. Current, published và historical version luôn read-only; thay đổi nội dung đã publish phải tạo version mới. Migration chỉ thêm cột nullable vào waypoint version, không backfill metadata giả hoặc đổi geometry. Public summary có `poiCount`; detail/version trả POI cùng waypoint theo route order và không trả source plan/private data.

POI không được copy vào Flight Plan trong Phase 3A. Flight Plan tạo từ template tiếp tục lưu template/version provenance và route operational; plan cũ giữ V1, use mới sau publish giữ V2. Restricted Zones, weather, terrain, battery, Safety Rules và Analysis hiện hành không đọc POI và không bị POI bỏ qua. Publish POI không đổi Save/Use metrics; chỉ persist Flight Plan mới tăng `useCount`.

Owner UI dùng editor nhẹ trên pending version với list/map selection và dialog có validation; không kéo/xóa waypoint hoặc sửa geometry. Public detail hiển thị điểm nổi bật, card chỉ hiển thị count. Phase 3A không có ảnh/video/upload, verified flight, review/rating, POI search/ranking, recommendation hoặc social/community.

## Phase 3B — Template Media / Cover / Gallery

Ảnh là presentation content ở Template root, không phải route snapshot. Mỗi upload tạo một `FlightPlanTemplateMedia` trong Gallery; Cover chỉ là nullable reference tới một media cùng Template. Thay Cover, alt/caption hoặc order không tạo Template Version và không thay POI/provenance. POI-specific media defer 3B.1 vì waypoint identity là version-scoped.

Phase 3B hỗ trợ JPEG/PNG/WebP tĩnh, tối đa 8 MiB và 40 MP mỗi file, 8 ảnh mỗi Template. Backend decode, normalize orientation, strip metadata/EXIF GPS và re-encode thành WebP CARD/FULL; raw original, SVG, video và animated formats không được public. Alt text bắt buộc; caption plain text tùy chọn.

Objects nằm trong S3-compatible bucket private bằng server-generated keys. API chỉ trả short-lived signed URLs sau ownership/visibility check; DRAFT/HIDDEN/ARCHIVED không public và URL cũ hết hạn tối đa sau 5 phút. Existing Template không ảnh vẫn hợp lệ và dùng route fallback.

Owner Gallery manager tái sử dụng shared FileDropzone, có upload/edit/set Cover/reorder/remove và confirmation; public detail có Gallery/lightbox keyboard-accessible. Discovery summary chỉ có Cover, không tải Gallery. Media mutation không thay Save/Use metrics, Template Version, POI, Flight Plan hoặc Analysis.

Phase 3B đã được triển khai end-to-end bằng migration forward-only `AddFlightPlanTemplateMedia1784558000000`, private S3-compatible storage và signed URL TTL 300 giây. Runtime verifier trên MySQL/MinIO thật xác minh owner/viewer authorization, lifecycle ARCHIVED, Cover/order, EXIF stripping, giới hạn Gallery dưới hai upload đồng thời, cleanup derivative thất bại và cleanup toàn bộ fixture. Migration đã chạy idempotent trên database development; `migration:check` không còn pending.

Validation cuối đạt `format:check`, lint, strict type-check, 599 API tests, 626 Web tests, production build và verifier M21 gồm 50 API + 59 Web focused tests. Browser QA không chạy vì môi trường không cung cấp browser binding; HTTP runtime xác minh Web và API khởi động, còn accessibility/dialog behavior được bao phủ bằng component tests.

## Phase 3C — Confirmed Flight Usage

Phase 3C nối Template với Flight Log bằng provenance explicit, không route matching:

```text
Template/immutable Version
→ persisted FlightPlan.sourceTemplateId/sourceTemplateVersionId
→ one or more FlightLog records
→ canonical qualityStatus = CONFIRMED
→ derived confirmedFlightCount
```

`useCount` là số Flight Plan persisted từ Template. `confirmedFlightCount` là số Flight Plan khác nhau có ít nhất một Flight Log confirmed và chưa archive. Vì một Flight Plan có thể có nhiều log, hai confirmed logs cho cùng plan vẫn chỉ tính một. Manual/CSV dùng cùng confirmation semantics; CSV chỉ có thể confirmed sau scan và processing hợp lệ. Plan archive không xóa historical evidence, còn archived Flight Log không còn là evidence hiện hành.

Template total group theo `sourceTemplateId`; version total group theo exact `sourceTemplateVersionId`. Version mới bắt đầu từ 0 và không kế thừa evidence của version trước. Metric được derive bằng aggregate query và index, không có counter/table/boolean verified riêng.

Public API chỉ trả aggregate number. Không trả consumer identity, Flight Plan/Flight Log ID, telemetry, CSV metadata hoặc analysis reference. UI dùng wording “chuyến bay đã xác nhận” và giải thích rõ đây là bằng chứng có nhật ký được xác nhận trên SkyRoute, không phải chứng nhận an toàn/pháp lý. Metric không tham gia Analysis, Restricted Zones, weather, Safety Rules, Drone/Battery validation hoặc READY policy.

Rating, review, comment, creator badge, notification, moderation, recommendation và mọi Phase 4/5 social feature vẫn ngoài phạm vi.

Phase 3C đã được triển khai end-to-end bằng migration forward-only `AddConfirmedTemplateUsageIndex1784559000000`. Aggregate query đếm distinct Flight Plan theo provenance đầy đủ và dùng composite index `flight_logs(flight_plan_id, quality_status, archived_at)`; không có counter hoặc bảng evidence thứ hai.

Runtime verifier trên MySQL thật xác minh các chuyển tiếp `0 → use-only → incomplete → confirmed`, duplicate logs không double-count, invalid/non-template không tăng metric, V1/V2 tách biệt, archived log bị loại và archived plan vẫn giữ historical evidence. Verifier đồng thời kiểm tra index bằng `SHOW INDEX`, query plan bằng `EXPLAIN` và tự xóa database fixture tạm.

Validation cuối đạt Prettier, lint, strict type-check, 601 API tests, 628 Web tests, production build, migration show/check, verifier M22 gồm 31 API + 68 Web focused tests và visual-consistency verifier 139 tests. Internal-code verifier pass. Browser QA không chạy vì môi trường không cung cấp browser binding; Web/API startup đã được xác minh. Hai verifier repository ngoài phạm vi M22 vẫn fail đúng baseline: language verifier ở Admin Safety Rule với từ `occurrences`, và status-badge verifier ở Admin Safety Rule/Route Map.

## Phase 4A — Rating Model & Eligibility

Phase 4A thêm một ý kiến 1-5 sao cho mỗi user/template. Eligibility chỉ phát sinh sau khi user đã persist Flight Plan với provenance Template + immutable Version; Save, xem detail hoặc hủy wizard không đủ điều kiện. Owner không tự rating và create/update chỉ dùng Template `PUBLISHED`.

Rating lưu exact version user đã dùng nhưng uniqueness vẫn là `(user, template)`, nên mỗi user chỉ đóng góp một phiếu. Version user dùng gần nhất là default; client chỉ được chọn eligible version. Publish version mới không rewrite provenance rating cũ hoặc reset Template aggregate.

`averageRating` và `ratingCount` derive bằng `AVG/COUNT`; zero rating dùng average null. Public API không trả rater identity/individual scores. Confirmed Flight Log không bắt buộc để rating và chỉ cung cấp `hasConfirmedFlight` theo predicate Phase 3C.

UI đánh giá route usefulness/description quality, không phải mức an toàn hoặc phê duyệt bay. Rating không tham gia Restricted Zones, weather, Safety Rules, Drone/Battery, READY hay Analysis. Review text, moderation và recommendation tiếp tục deferred.

Phase 4A đã được triển khai end-to-end bằng migration forward-only `CreateFlightPlanTemplateRatings1784560000000`, `FlightPlanTemplateRatingService`, PUT/DELETE own rating, aggregate độc lập và detail context trong một request. Discovery chỉ nhận average/count; detail không expose rater identity, plan/log ID hoặc rating của user khác.

Runtime verifier M23 trên MySQL database tạm chứng minh never-used/owner/version spoof bị chặn, race cùng user chỉ tạo một row, update không tăng count, hai consumer cho aggregate đúng, confirmed log chỉ đổi credibility metadata, V2 đổi provenance rating nhưng không đổi uniqueness, unpublish giữ rating, delete vẫn hoạt động khi unavailable, republish khôi phục aggregate, index/EXPLAIN đúng và fixture được cleanup. Migration đã chạy trên development database và `migration:check` không còn pending.

Validation cuối đạt Prettier, lint, strict type-check, 614 API tests, 633 Web tests, production build, M23 verifier 47 API + 38 Web focused tests, visual-consistency verifier 139 tests, form validation audit và internal-code verifier. Web/API runtime trả HTTP 200. Browser QA không chạy vì browser binding không khả dụng. Hai verifier repository ngoài phạm vi M23 vẫn fail đúng baseline: language verifier tại Admin Safety Rule với identifier `occurrences`, dialog architecture verifier tại shared FileDropzone; rating UI không tạo violation mới. Phase 4B review/moderation/recommendation chưa được triển khai.

## Phase 4B — Template Reviews

Phase 4B được phê duyệt như phần mở rộng văn bản tùy chọn của Phase 4A Rating. Mỗi Rating có tối đa một Review qua unique `rating_id`; Rating có thể tồn tại độc lập, Review không thể tồn tại không Rating và không lặp user/template/version/score. Body là plain text 1-1500 ký tự; body rỗng không được persist.

Eligibility tiếp tục dùng persisted Flight Plan provenance của Phase 4A. Review kế thừa exact Template Version từ Rating; owner không self-review, Save/xem/hủy wizard không đủ điều kiện. `hasConfirmedUsage` được derive lúc đọc từ Flight Log canonical cho đúng reviewer/template/version và chỉ hiển thị “Đã thực hiện chuyến bay”, không phải chứng nhận danh tính, an toàn hoặc pháp lý.

Public Review DTO chỉ gồm opaque Review ID, body, score, displayName an toàn, versionNumber, confirmed boolean và timestamps. Không expose email/user/rating/version IDs, Flight Plan/Flight Log hoặc telemetry. `reviewCount` khác `ratingCount`; aggregate dùng subquery độc lập. Public list có pagination và sort chronology deterministic, không N+1 reviewer/version/confirmation.

Frontend dùng một editor sao + nhận xét trên Template Detail, Review list có loading/empty/error/retry/sort/page và hai delete semantics rõ: xóa nhận xét giữ score, xóa đánh giá cascade nhận xét. Report, moderation, creator reply, helpful vote, review media và recommendation tiếp tục deferred sang review gate riêng.

Phase 4B đã được triển khai end-to-end bằng migration forward-only `CreateFlightPlanTemplateReviews1784561000000`. Migration đã chạy trên development database và `migration:check` không còn pending. Runtime verifier M24 tạo database MySQL tạm, chạy đủ migration và chứng minh owner/never-used bị chặn, concurrent combined upsert chỉ có một Rating/Review, exact-version confirmed badge thay đổi theo Flight Log canonical, rating-only rồi thêm Review, xóa Review giữ Rating, xóa Rating cascade Review, cross-user ownership, V1/V2 provenance, hide/republish visibility, public DTO privacy, unique index/schema và cleanup fixture.

Validation cuối đạt Prettier, lint, strict type-check, 625 API tests, 640 Web tests, production API/Web build, M24 verifier 55 API + 64 Web focused tests, M23 regression verifier, migration check và internal-code verifier. API production `/health/ready` và web development route trả HTTP 200. Browser/manual keyboard, responsive và visual QA không chạy vì browser binding không khả dụng. Hai verifier repository ngoài phạm vi M24 vẫn fail đúng baseline đã ghi ở M23: language verifier tại Admin Safety Rule với identifier `occurrences`, dialog architecture verifier tại shared FileDropzone; Review UI dùng shared ConfirmationDialog và không tạo violation mới. Phase 4C report/moderation và Phase 5 recommendation chưa được triển khai.

## Phase 4C — Report + Admin Moderation

Report là tín hiệu authenticated yêu cầu Admin xem xét, không phải quyết định và không tự động đổi visibility theo số lượng. Target Phase 4C chỉ gồm Template `PUBLISHED` và Review `VISIBLE` của user khác. Mỗi reporter có tối đa một report `OPEN` trên một target; Redis rate limit bảo vệ burst trên nhiều target. Report đóng được giữ lịch sử và có thể report lại; public/creator/reviewer không thấy count, reporter, details hoặc moderator note.

Template tiếp tục dùng lifecycle `DRAFT|PUBLISHED|HIDDEN|ARCHIVED`; không có `REPORTED`/`REMOVED`. Admin hide `PUBLISHED -> HIDDEN` và restore `HIDDEN -> PUBLISHED`. Owner được sửa metadata/media/pending version khi HIDDEN để khắc phục nhưng không publish, use hoặc archive. Hide không xóa Version, POI, Media, Saved, Rating, Review, Flight Plan, Flight Log, provenance hoặc metrics; stale use được backend revalidate và chặn.

Review có moderation state `VISIBLE|HIDDEN|REMOVED`. Hide/restore là reversible; remove là strong state nhưng có explicit Admin recovery. Author có thể sửa HIDDEN Review mà state vẫn HIDDEN; REMOVED Review không thể được normal mutation làm public lại. Creator chỉ được report Review user khác. Rating, score/version, average và ratingCount luôn được giữ; `reviewCount` chỉ đếm VISIBLE Review.

Mọi moderation command là Admin-only, explicit, transactional, conflict-aware và ghi AuditLog bắt buộc. Report UI dùng taxonomy tiếng Việt, details plain text và không kết tội trước quyết định. Admin queue group theo target, bounded/paginated và dùng DTO allowlist. Appeals, notifications, strikes, automated/AI moderation, creator reply/helpful vote và Phase 5 recommendation vẫn deferred.

Phase 4C đã được triển khai end-to-end bằng hai migration forward-only `AddFlightPlanTemplateModeration1784562000000` và `ExtendAuditForTemplateModeration1784563000000`. Schema giữ lịch sử report, dùng generated nullable key để bảo đảm tối đa một report `OPEN` theo reporter/target trong MySQL, thêm moderation metadata cho Template/Review và mở rộng AuditLog enum. Cả hai migration đã chạy trên database development; `migration:show` đánh dấu `[X]` và `migration:check` không còn pending.

Backend cung cấp report Template/Review có validation, ownership/author guard, Redis rate limit và duplicate-race mapping; Admin API cung cấp grouped queue/detail cùng hide/restore Template, hide/restore/remove Review và dismiss report. Mutation moderation chạy trong transaction có pessimistic lock, expected timestamp conflict và required AuditLog. Public DTO không lộ reporter/report count/details/note; hidden/removed content giữ Rating, version, provenance và historical data, trong khi `reviewCount` chỉ đếm Review `VISIBLE`.

Frontend có report dialog với taxonomy cố định, validation `OTHER`, submit lock và thông báo lỗi an toàn; owner/reviewer nhận trạng thái remediation phù hợp. Admin có route list/detail, URL filters, pagination, target changed/unavailable context, confirmation và scoped cache invalidation trong existing Admin shell.

Validation cuối đạt Prettier, lint, strict type-check, 631 API tests, 642 Web tests, production API/Web build, M25 verifier gồm 13 API focused tests + runtime MySQL cross-user/Admin + 52 Web focused tests, migration show/check và HTTP smoke `200` cho Template list, Admin moderation, API live/readiness. Upload, visual-consistency và internal-code verifiers pass. Browser QA không chạy vì browser runtime không cung cấp binding. Các verifier global còn fail đúng baseline ngoài Phase 4C: language tại identifier Safety Rule `occurrences`, motion tại Drone/Flight Logs/Flight Plan wizard, dialog architecture tại shared FileDropzone và status-badge tại Admin Safety Rule/Route Map. Phase 4C không sửa các file baseline đó và Phase 5 chưa được triển khai.
