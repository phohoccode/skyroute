# SkyRoute

SkyRoute là ứng dụng hỗ trợ người vận hành drone lập kế hoạch bay, thiết kế lộ trình theo waypoint,
ước tính pin và xem xét các yếu tố như khu vực hạn chế, thời tiết, địa hình và quy tắc an toàn.
Hệ thống cũng hỗ trợ quản trị dữ liệu dùng chung và đối chiếu dự đoán với nhật ký chuyến bay thực tế.

SkyRoute phục vụ lập kế hoạch và hỗ trợ ra quyết định. Đây không phải hệ thống điều khiển drone, cơ
quan phê duyệt chuyến bay hay công cụ bảo đảm một chuyến bay an toàn hoặc hợp pháp.

## 1. Tổng quan

Một kế hoạch bay drone thường phải kết hợp nhiều nguồn dữ liệu: cấu hình drone và pin, thời điểm
bay, lộ trình, khu vực hạn chế, thời tiết, địa hình và quy tắc vận hành. SkyRoute gom các dữ liệu đó
vào một quy trình có thể truy vết:

- quản lý drone và pin thuộc tài khoản;
- tạo kế hoạch bay và chỉnh sửa Home Point, waypoint, độ cao, tốc độ, thời gian dừng;
- tính quãng đường, thời gian và mức tiêu thụ pin dự kiến;
- chạy phân tích chuyến bay bất đồng bộ;
- trình bày cảnh báo, blocker, điểm an toàn, độ tin cậy và nguồn dữ liệu;
- lưu lịch sử phân tích theo phiên bản của lộ trình và quy tắc;
- nhập nhật ký chuyến bay thủ công hoặc bằng CSV để so sánh dự đoán với thực tế.

Không gian quản trị cung cấp dữ liệu dùng chung có phiên bản cho mẫu drone, khu vực hạn chế và quy
tắc an toàn, đồng thời ghi nhật ký kiểm toán cho các thao tác nhạy cảm.

## 2. Cảnh báo trách nhiệm vận hành

SkyRoute là công cụ hỗ trợ lập kế hoạch và ra quyết định. Hệ thống không thay thế:

- phê duyệt của cơ quan quản lý;
- yêu cầu pháp lý tại địa phương;
- quy trình vận hành được chứng nhận;
- đánh giá thực địa, kiểm tra thiết bị và quyết định cuối cùng của người vận hành.

Trạng thái **Sẵn sàng** chỉ phản ánh các điều kiện, quy tắc và dữ liệu hiện có trong SkyRoute tại
thời điểm phân tích. Dữ liệu provider có thể thiếu, chậm hoặc không còn hiện hành. Điểm số cao không
che một blocker và không phải chứng nhận an toàn.

## 3. Chức năng chính

### Không gian người dùng

- Đăng ký, đăng nhập, làm mới phiên, đăng xuất, cập nhật tên hiển thị và đổi mật khẩu.
- Quản lý drone, cấu hình tùy chỉnh và pin; dữ liệu luôn được giới hạn theo quyền sở hữu.
- Tạo, sửa, sao chép và lưu trữ kế hoạch bay.
- Lưu Flight Plan thành template riêng tư, chủ động công bố/hủy công bố, khám phá template đã công bố và tạo kế hoạch mới từ snapshot bất biến.
- Lưu/bỏ lưu template công khai, xem thư viện mẫu đã lưu/đã sử dụng và phát hành route version mới mà vẫn giữ provenance cũ.
- Gắn Điểm nổi bật (POI) vào waypoint của phiên bản template đang chờ, sau đó công bố thành snapshot bất biến để hiển thị trên bản đồ và danh sách route.
- Quản lý Cover/Gallery ảnh của template với upload riêng tư, sắp xếp, alt text/caption, ảnh WebP đã loại metadata và URL ký ngắn hạn.
- Xem số chuyến bay đã xác nhận được derive từ Flight Log theo từng template và version, không dùng chỉ số này như chứng nhận an toàn hoặc phê duyệt bay.
- Đánh giá template 1–5 sao theo đúng phiên bản đã sử dụng, thêm nhận xét plain text tùy chọn và tự xóa đánh giá/nhận xét của mình.
- Báo cáo template hoặc nhận xét của người khác để Admin xem xét; báo cáo không tự động ẩn nội dung hay thay đổi kết quả an toàn.
- Chọn drone, pin, thời gian dự kiến và tỷ lệ pin dự phòng.
- Tìm địa điểm ưu tiên Việt Nam qua geocoding server-side, sau đó thiết kế lộ trình trên MapLibre với Home Point, waypoint, kéo thả, sắp xếp và chỉnh thông số.
- Xem khu vực hạn chế đã phát hành trên bản đồ và trong kết quả phân tích.
- Theo dõi tiến độ phân tích qua Server-Sent Events (SSE), có polling dự phòng.
- Xem báo cáo gồm trạng thái an toàn, findings, pin, thời tiết, địa hình, độ tin cậy và độ mới dữ
  liệu.
- Nhập nhật ký chuyến bay thủ công hoặc CSV, liên kết với kế hoạch/phân tích và so sánh dự đoán với
  thực tế.

### Không gian quản trị

- Theo dõi health, provider, queue và tình trạng vận hành cơ bản.
- Quản lý trạng thái người dùng: đang hoạt động, bị khóa hoặc đã lưu trữ.
- Tạo bản nháp, sửa, phát hành, tạo phiên bản mới và lưu trữ mẫu drone.
- Xem trước và nhập nhiều bản nháp mẫu drone bằng JSON.
- Vẽ hoặc nhập GeoJSON cho khu vực hạn chế, kiểm tra geometry, xem trước, phát hành và lưu trữ.
- Tạo quy tắc an toàn theo cấu hình có kiểu, xem trước thay đổi, phát hành phiên bản và lưu trữ.
- Lọc và xử lý hàng đợi báo cáo template/nhận xét; bỏ qua báo cáo, ẩn/khôi phục template hoặc ẩn/gỡ/khôi phục nhận xét với kiểm tra conflict.
- Tra cứu nhật ký kiểm toán với actor, hành động, dữ liệu trước/sau và request correlation ID.

## 4. Luồng sử dụng chính

### Lập kế hoạch và phân tích chuyến bay

```text
Đăng ký hoặc đăng nhập
→ Tạo drone và pin
→ Chọn drone, pin và thời gian dự kiến
→ Đặt Home Point và waypoint
→ Lưu kế hoạch bay
→ Chạy phân tích chuyến bay
→ Theo dõi tiến độ
→ Xem báo cáo an toàn
→ Đánh dấu Sẵn sàng nếu phân tích mới nhất còn hiệu lực và không có blocker
```

Thay đổi lộ trình hoặc input phân tích làm tăng phiên bản và khiến kết quả cũ trở thành lỗi thời.

### Mẫu kế hoạch bay

```text
Flight Plan có route hoàn chỉnh
→ Lưu thành mẫu DRAFT riêng tư
→ Công bố có xác nhận
→ Người dùng khác khám phá và xem route chỉ đọc
→ Dùng mẫu với drone, pin và thời gian của chính mình
→ Tạo Flight Plan DRAFT mới và chạy phân tích mới
```

Template Core chỉ giữ snapshot route cần tái sử dụng. Hệ thống không sao chép thiết bị, thời gian
bay, weather, analysis, Safety Score hoặc report của kế hoạch nguồn. Các phase mở rộng hiện có bổ
sung thư viện cá nhân, POI, Cover/Gallery, số chuyến bay đã xác nhận, rating, review và moderation;
chúng không thay đổi ownership của drone/pin hoặc thay thế một phân tích mới trên Flight Plan được tạo.

Tab Khám phá hỗ trợ tìm theo tên hoặc location đã xác định, lọc category/quãng đường/thời lượng,
sắp xếp mới nhất, được lưu nhiều nhất hoặc được dùng nhiều nhất, giữ bộ lọc trong URL và xem kết quả trên cards cùng
bản đồ. Số lượt dùng lấy từ Flight Plan đã tạo thật. Phase 2B bổ sung Save/Unsave, “Đã lưu”,
“Đã sử dụng” và pending route version. Phase 2C chuẩn hóa số lượt lưu/sử dụng, cache và các trạng thái UX; evidence nằm tại [docs/m19-template-metrics-ux-hardening.md](docs/m19-template-metrics-ux-hardening.md). Phase 3A bổ sung POI theo waypoint/version. Phase 3B bổ sung Cover/Gallery ảnh private với sanitized WebP và signed delivery. Phase 3C hiển thị aggregate chuyến bay đã xác nhận từ Flight Log theo distinct plan và exact template version; chỉ số không phải chứng nhận an toàn/pháp lý. Phase 4A bổ sung rating 1–5 sao có eligibility/version provenance; Phase 4B bổ sung nhận xét plain text tùy chọn, public-safe; Phase 4C bổ sung report authenticated và Admin moderation có audit, không auto-hide và không thay thế phân tích an toàn. Recommendation và các tương tác social khác vẫn ngoài phạm vi.

### Nhật ký chuyến bay

```text
Nhập thủ công hoặc tải CSV
→ Cách ly tệp
→ Quét mã độc
→ Parse và chuẩn hóa dữ liệu
→ Liên kết kế hoạch/phân tích
→ So sánh dự đoán với thực tế
→ Xác nhận hoặc đánh dấu không hợp lệ
```

## 5. Kiến trúc hệ thống

Repository là pnpm monorepo gồm hai ứng dụng. Không có workspace worker riêng; analysis worker,
malware scan worker và flight-log processing worker chạy trong tiến trình API khi các cờ tương ứng
được bật.

```text
Trình duyệt
    │
    ├── Next.js Web
    │       ├── TanStack Query
    │       ├── Auth/session client
    │       └── MapLibre + Terra Draw
    │
    └── REST/SSE
            │
            ▼
        NestJS API
            ├── MySQL 8 / TypeORM
            ├── Redis / BullMQ
            ├── Analysis worker
            ├── Flight-log scan và processing workers
            ├── MinIO / S3-compatible object storage
            ├── ClamAV
            └── Open-Meteo weather và elevation providers
```

API là ranh giới bảo mật: NestJS guards kiểm tra xác thực và role; service/policy kiểm tra ownership.
Frontend route protection và menu theo role chỉ bổ sung trải nghiệm người dùng.

## 6. Công nghệ sử dụng

| Thành phần      | Công nghệ                                             | Vai trò                                       |
| --------------- | ----------------------------------------------------- | --------------------------------------------- |
| Workspace       | pnpm 10.14.0                                          | Quản lý monorepo và scripts                   |
| Runtime         | Node.js >= 20.9                                       | Chạy Web, API và công cụ                      |
| Frontend        | Next.js 16.2.10, React 19                             | App Router, rendering và giao diện            |
| Styling/UI      | Tailwind CSS 4, Radix/shadcn-style primitives, Lucide | Design tokens và component truy cập được      |
| Form/validation | React Hook Form 7, Zod 4                              | Form state và validation có kiểu              |
| Server state    | TanStack Query 5                                      | Cache, query và mutation                      |
| Bản đồ          | MapLibre GL 5                                         | Hiển thị lộ trình và khu vực hạn chế          |
| Geometry editor | Terra Draw 1.32                                       | Vẽ và chỉnh Polygon/MultiPolygon              |
| Backend         | NestJS 11                                             | REST API, SSE, dependency injection và guards |
| Database        | MySQL 8.4, InnoDB                                     | Dữ liệu quan hệ và spatial SRID 4326          |
| ORM/driver      | TypeORM 1.1, `mysql2`                                 | Entity, transaction và migration              |
| Cache/queue     | Redis 7.4, BullMQ 5                                   | Cache, rate limit, event và background jobs   |
| Object storage  | AWS SDK S3, MinIO local                               | Lưu tệp CSV cách ly và tệp đã tin cậy         |
| Xử lý ảnh       | Sharp 0.35                                            | Chuẩn hóa Template Media và loại metadata ảnh |
| Malware scanner | ClamAV 1.4                                            | Quét tệp qua daemon `clamd`                   |
| Provider        | Open-Meteo, MapTiler Geocoding                        | Thời tiết, độ cao và tìm kiếm địa điểm        |
| Kiểm thử        | Vitest 4, Testing Library, jsdom                      | Unit, integration và component test           |
| Container       | Docker Compose                                        | Hạ tầng local                                 |

## 7. Cấu trúc thư mục

```text
.
├── .github/workflows/       # GitHub Actions
├── apps/
│   ├── api/
│   │   ├── scripts/         # Seed, verifier, benchmark và migration checks
│   │   ├── src/
│   │   │   ├── common/      # Auth, HTTP, logging, rate limit, operations
│   │   │   ├── config/      # Environment validation và Nest config
│   │   │   ├── database/    # TypeORM DataSource và migrations
│   │   │   └── modules/     # Các module nghiệp vụ
│   │   └── test/
│   └── web/
│       ├── scripts/         # Static/UI verifiers
│       ├── src/
│       │   ├── app/         # Next.js App Router
│       │   ├── components/  # Shell và UI dùng chung
│       │   ├── features/    # API client, types, validation và feature UI
│       │   └── lib/
│       └── test/
├── docs/                    # Đặc tả, kiến trúc, runbook và hướng dẫn UI
├── docker-compose.yml       # MySQL, Redis, MinIO và ClamAV
├── PROJECT_CONTEXT_HANDOFF.md
├── PROJECT_FUNCTIONAL_INVENTORY.md
└── package.json
```

Repository không có `packages/` hoặc ứng dụng worker độc lập.

## 8. Yêu cầu môi trường

- Node.js 20.9 trở lên.
- pnpm 10 trở lên; repository khai báo phiên bản 10.14.0.
- Docker Engine hoặc Docker Desktop có Docker Compose.
- Git nếu cần làm việc với lịch sử repository.

Hướng dẫn local dùng MySQL trong Docker. XAMPP và MariaDB không phải thành phần của stack chuẩn.
Các command trong README chạy từ thư mục gốc repository và dùng được trên Windows, macOS hoặc Linux
trừ khi block lệnh ghi rõ PowerShell.

## 9. Cài đặt

Từ thư mục gốc của repository đã có trên máy:

```bash
pnpm install --frozen-lockfile
```

Tạo các file môi trường local.

Windows PowerShell:

```powershell
Copy-Item .env.docker.example .env.docker
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

macOS/Linux:

```bash
cp .env.docker.example .env.docker
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Ba file local trên đã được Git ignore. Không commit credential thật.

Sau khi cấu hình, chuẩn bị dữ liệu:

```bash
pnpm infra:up
pnpm migration:run
pnpm migration:check
pnpm seed:drone-models
pnpm seed:restricted-zones
pnpm seed:safety-rules
```

Các seed có mục đích phát triển/MVP. Mẫu drone và khu vực hạn chế mang nhãn SkyRoute Demo, không
phải thông số nhà sản xuất hoặc dữ liệu hàng không chính thức.

## 10. Cấu hình biến môi trường

Danh mục đầy đủ và giá trị mặc định nằm trong:

- [Cấu hình environment](docs/environment-configuration.md)
- [Web environment template](apps/web/.env.example)
- [API environment template](apps/api/.env.example)
- [Docker environment template](.env.docker.example)

### Web

| Biến                                   |      Bắt buộc | Ý nghĩa                                 | Ví dụ an toàn                   |
| -------------------------------------- | ------------: | --------------------------------------- | ------------------------------- |
| `NEXT_PUBLIC_API_BASE_URL`             |            Có | Origin của NestJS API                   | `http://localhost:3001`         |
| `NEXT_PUBLIC_MAP_STYLE_URL`            |            Có | MapLibre style URL                      | OpenFreeMap URL trong template  |
| `NEXT_PUBLIC_SITE_URL`                 | Khi bật index | Canonical site origin                   | `http://localhost:3000` ở local |
| `NEXT_PUBLIC_ALLOW_INDEXING`           |            Có | Chỉ bật ở production chính thức         | `false`                         |
| `NEXT_PUBLIC_DEBUG_FLIGHT_PLAN_WIZARD` |         Không | Log chẩn đoán wizard, không chứa secret | `false`                         |
| `NEXT_PUBLIC_MAP_DEBUG`                |         Không | Chẩn đoán map request                   | `0`                             |
| `SECURITY_HSTS_ENABLED`                |         Không | HSTS cho Next server sau khi có HTTPS   | `false`                         |

Mọi biến `NEXT_PUBLIC_*` được đưa vào browser bundle. Không đặt token, password hoặc API key vào
các biến này.

### API và authentication

| Biến                        | Bắt buộc | Ý nghĩa                                                                 | Ví dụ an toàn              |
| --------------------------- | -------: | ----------------------------------------------------------------------- | -------------------------- |
| `NODE_ENV`                  |       Có | Môi trường chạy                                                         | `development`              |
| `API_PORT`                  |       Có | Cổng HTTP của API                                                       | `3001`                     |
| `WEB_ORIGIN`                |       Có | Origin Web được phép qua CORS; hỗ trợ danh sách phân tách bằng dấu phẩy | `http://localhost:3000`    |
| `JWT_ACCESS_SECRET`         |       Có | Khóa ký access token, tối thiểu 32 ký tự                                | Tạo chuỗi ngẫu nhiên riêng |
| `JWT_ACCESS_TTL_SECONDS`    |       Có | Tuổi thọ access token                                                   | `900`                      |
| `REFRESH_TOKEN_TTL_SECONDS` |       Có | Tuổi thọ refresh session                                                | `2592000`                  |
| `PASSWORD_HASH_ROUNDS`      |       Có | Số vòng bcrypt                                                          | `12`                       |
| `TRUST_PROXY_HOPS`          |       Có | Số reverse proxy tin cậy                                                | `0` ở local                |

Access token là bearer JWT ngắn hạn. Refresh token opaque được rotation; API chỉ lưu hash. Web hiện
lưu credential phiên trong `sessionStorage`, vì vậy bảo vệ chống XSS vẫn là yêu cầu quan trọng.

### MySQL, Redis và object storage

| Biến                                    | Bắt buộc | Ý nghĩa                          | Ví dụ an toàn           |
| --------------------------------------- | -------: | -------------------------------- | ----------------------- |
| `DB_HOST`, `DB_PORT`                    |       Có | MySQL host/port                  | `localhost`, `3306`     |
| `DB_USERNAME`, `DB_PASSWORD`            |       Có | Credential MySQL                 | User local riêng        |
| `DB_DATABASE`                           |       Có | Database ứng dụng                | `skyroute_db`           |
| `DB_LOGGING`                            |       Có | Log query không nhạy cảm         | `false`                 |
| `REDIS_HOST`, `REDIS_PORT`              |       Có | Redis cho queue/cache/rate limit | `localhost`, `6379`     |
| `OBJECT_STORAGE_ENDPOINT`               |       Có | S3-compatible endpoint           | `http://localhost:9000` |
| `OBJECT_STORAGE_REGION`                 |       Có | S3 region                        | `us-east-1`             |
| `OBJECT_STORAGE_ACCESS_KEY`             |       Có | Access key                       | Giá trị local riêng     |
| `OBJECT_STORAGE_SECRET_KEY`             |       Có | Secret key                       | Giá trị local riêng     |
| `OBJECT_STORAGE_BUCKET`                 |       Có | Bucket Flight Log/Template Media | `skyroute`              |
| `OBJECT_STORAGE_FORCE_PATH_STYLE`       |       Có | Tương thích MinIO                | `true`                  |
| `TEMPLATE_MEDIA_MAX_FILE_BYTES`         |       Có | Giới hạn byte mỗi ảnh template   | `8388608`               |
| `TEMPLATE_MEDIA_MAX_IMAGES`             |       Có | Số ảnh tối đa mỗi template       | `8`                     |
| `TEMPLATE_MEDIA_SIGNED_URL_TTL_SECONDS` |       Có | Tuổi thọ URL ảnh đã ký           | `300`                   |

Web server/build cũng nhận `OBJECT_STORAGE_ENDPOINT` (không chứa credential) để cho phép đúng
origin signed Template Media trong CSP `img-src`. Giá trị này phải khớp endpoint browser truy cập
được mà API dùng để ký URL; local là `http://localhost:9000`.

Giữ `DB_PORT/DB_DATABASE/DB_PASSWORD` đồng bộ với
`MYSQL_HOST_PORT/MYSQL_DATABASE/MYSQL_ROOT_PASSWORD` trong `.env.docker`. Credential production
phải được cấp qua secret manager, không dùng giá trị local.

### Worker, scanner và provider

| Biến                                           |         Bắt buộc | Ý nghĩa                            | Ví dụ an toàn        |
| ---------------------------------------------- | ---------------: | ---------------------------------- | -------------------- |
| `ANALYSIS_WORKER_ENABLED`                      |               Có | Chạy analysis worker trong API     | `true`               |
| `FLIGHT_LOG_PROCESSING_WORKER_ENABLED`         |               Có | Chạy CSV processing worker         | `true`               |
| `FLIGHT_LOG_SCAN_WORKER_ENABLED`               |               Có | Chạy malware scan worker           | `true`               |
| `FLIGHT_LOG_MALWARE_SCANNER_MODE`              | Có ở setup chuẩn | Chọn `CLAMAV` hoặc test adapter    | `CLAMAV`             |
| `FLIGHT_LOG_SCAN_HOST`, `FLIGHT_LOG_SCAN_PORT` |       Với ClamAV | Địa chỉ `clamd`                    | `127.0.0.1`, `3310`  |
| `WEATHER_PROVIDER`                             |               Có | Weather adapter duy nhất của MVP   | `OPEN_METEO`         |
| `WEATHER_API_BASE_URL`                         |               Có | Open-Meteo Forecast API            | URL trong template   |
| `ELEVATION_PROVIDER`                           |               Có | Elevation adapter duy nhất của MVP | `OPEN_METEO`         |
| `ELEVATION_API_BASE_URL`                       |               Có | Open-Meteo Elevation API           | URL trong template   |
| `GEOCODING_PROVIDER`                           |               Có | Place-search adapter               | `MAPTILER`           |
| `GEOCODING_API_BASE_URL`                       |               Có | MapTiler Geocoding API             | URL trong template   |
| `GEOCODING_API_KEY`                            | Khi bật tìm kiếm | Khóa server-side, không public     | Cấp qua secret store |

Template API còn chứa timeout, retry, concurrency, retention, rate limit, sampling và threshold.
Không cần thay đổi các giá trị đó để chạy local lần đầu; đọc chú thích trong template trước khi
điều chỉnh.

### Hạ tầng Docker

| Nhóm biến          | Vai trò                                  |
| ------------------ | ---------------------------------------- |
| `MYSQL_*`          | Cổng, database và credential MySQL local |
| `REDIS_HOST_PORT`  | Cổng Redis trên host                     |
| `CLAMAV_HOST_PORT` | Cổng `clamd` trên host                   |
| `MINIO_*`          | Cổng, bucket và credential MinIO local   |

## 11. Khởi động hạ tầng

```bash
pnpm infra:up
```

Script khởi động và chờ healthy:

| Service       | Endpoint mặc định       | Vai trò                      |
| ------------- | ----------------------- | ---------------------------- |
| MySQL 8.4     | `localhost:3306`        | Database InnoDB/spatial      |
| Redis 7.4     | `localhost:6379`        | Cache, queue và rate limit   |
| MinIO API     | `http://localhost:9000` | S3-compatible object storage |
| MinIO console | `http://localhost:9001` | Quản trị storage local       |
| ClamAV        | `localhost:3310`        | Malware scanner              |

Bucket MinIO được tạo idempotent bởi service `object-storage-init`. ClamAV có thể cần thêm thời gian
để tải chữ ký trong lần chạy đầu.

Kiểm tra trạng thái hoặc log:

```bash
pnpm infra:ps
pnpm infra:logs
```

Dừng container nhưng giữ named volumes:

```bash
pnpm infra:down
```

`pnpm infra:reset` xóa toàn bộ volume MySQL, Redis và object storage local. Đây là lệnh phá hủy dữ
liệu và không cần cho quy trình hằng ngày.

## 12. Chạy ứng dụng local

Chạy Web và API đồng thời:

```bash
pnpm dev
```

| Thành phần      | URL                                  |
| --------------- | ------------------------------------ |
| Web             | `http://localhost:3000`              |
| API             | `http://localhost:3001`              |
| Health tổng hợp | `http://localhost:3001/health`       |
| Liveness        | `http://localhost:3001/health/live`  |
| Readiness       | `http://localhost:3001/health/ready` |

Chạy riêng từng ứng dụng:

```bash
pnpm --filter @skyroute/web dev
pnpm --filter @skyroute/api dev
```

Không cần command worker riêng. Các worker được NestJS khởi tạo trong API theo cấu hình environment.

## 13. Tài khoản và dữ liệu mẫu

- Đăng ký qua `/register` tạo tài khoản role `USER`, trạng thái đang hoạt động.
- `pnpm seed:drone-models` tạo các mẫu SkyRoute Demo còn thiếu.
- `pnpm seed:restricted-zones` tạo geometry giả lập để phát triển và kiểm thử spatial.
- `pnpm seed:safety-rules` tạo bộ quy tắc MVP còn thiếu.

Dataset demo đầy đủ chỉ dành cho development và cần opt-in rõ ràng:

```bash
ALLOW_DEMO_SEED=true DEMO_SEED_PASSWORD='mật-khẩu-đáp-ứng-chính-sách' pnpm seed:demo
ALLOW_DEMO_SEED=true pnpm seed:demo:verify
ALLOW_DEMO_SEED=true pnpm seed:demo:cleanup
```

Trên PowerShell, đặt các biến bằng `$env:ALLOW_DEMO_SEED='true'` và
`$env:DEMO_SEED_PASSWORD='...'` trước khi chạy command. Seed tạo một Admin và bốn persona người
dùng hư cấu với email kết thúc bằng `.demo@skyroute.local`. Mật khẩu không được lưu trong repository;
giá trị `DEMO_SEED_PASSWORD` được hash bằng cùng cơ chế bcrypt của API. Command bị chặn khi
`NODE_ENV=production`, không tự chạy lúc startup/migration và cleanup chỉ nhận diện dataset qua các
email demo ổn định.

Analysis, Redis/BullMQ history, CSV upload, Template Media, Confirmed Usage, Rating và Review không
được tạo giả. Các domain này chỉ nên xuất hiện sau khi chạy đúng provider, worker, storage và luồng
nghiệp vụ tương ứng.

Các seed không phải nguồn dữ liệu pháp lý, thông số nhà sản xuất hoặc credential production.

## 14. Kiểm thử và kiểm tra chất lượng

Các quality gate chính:

```bash
pnpm format
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm build
pnpm migration:check
```

- Vitest chạy unit, integration và component tests của API/Web.
- Testing Library và jsdom kiểm tra hành vi/accessibility frontend.
- Production build kiểm tra cả NestJS và Next.js.
- Migration check cần MySQL local và thất bại khi còn migration chưa áp dụng.

Các verifier còn được duy trì cho CI, security, performance và release gate:

```bash
pnpm verify:m3
pnpm verify:m3.4
pnpm verify:m14-security-baseline
pnpm verify:m14-upload-quarantine
pnpm verify:m14-operations
pnpm verify:m14-performance
pnpm verify:m14-accessibility-planner
pnpm benchmark:m14-spatial
pnpm verify:m16-template-core
pnpm verify:geocoding-quality
pnpm audit:form-validation-ui
```

Các integration verifier cần MySQL, Redis, MinIO hoặc ClamAV đang healthy. Sự tồn tại của script
không có nghĩa lần chạy gần nhất đã pass; luôn kiểm tra exit code trong môi trường hiện tại. CI tại
[GitHub Actions workflow](.github/workflows/ci.yml) chạy format check, lint, typecheck, tests, build
và migration job.

## 15. Các workflow quản trị quan trọng

### Mẫu drone

```text
Tạo một hoặc nhiều bản nháp
→ Kiểm tra dữ liệu
→ Phát hành phiên bản
→ Tạo phiên bản mới khi cần thay đổi
→ Lưu trữ
```

Phiên bản đã phát hành hoặc lưu trữ là read-only; thay đổi tiếp theo đi qua bản nháp phiên bản mới.

### Khu vực hạn chế

```text
Vẽ hoặc nhập GeoJSON vào bản nháp
→ Kiểm tra geometry và metadata
→ Xem trước giao cắt/trùng lặp
→ Lưu bản nháp
→ Phát hành
→ Xuất hiện trên bản đồ và phân tích khi còn hiệu lực
```

Import chỉ cập nhật bản nháp; không tự động phát hành.

### Quy tắc an toàn

```text
Chọn finding và cấu hình điều kiện
→ Lưu bản nháp
→ Xem trước thay đổi và tính hợp lệ
→ Phát hành phiên bản
→ Dùng cho các phân tích mới
```

Quy tắc mới không sửa ngược báo cáo lịch sử. Thao tác nhạy cảm được ghi audit.

### Kiểm duyệt template và nhận xét

```text
Người dùng gửi báo cáo có lý do
→ Báo cáo vào hàng đợi Admin, không tự ẩn nội dung
→ Admin kiểm tra target và dữ liệu đã thay đổi sau báo cáo
→ Bỏ qua báo cáo hoặc ẩn/gỡ/khôi phục nội dung
→ Ghi AuditLog trong cùng transaction với quyết định
```

Template bị ẩn không còn xuất hiện công khai hoặc tạo lượt dùng mới, nhưng version, POI, media,
rating, review, Flight Plan, Flight Log và provenance lịch sử vẫn được giữ. Kiểm duyệt nhận xét
không xóa rating tương ứng và không thay đổi Safety Score hay trạng thái Sẵn sàng.

## 16. Khu vực hạn chế và GeoJSON

- API và editor hỗ trợ GeoJSON `Polygon` và `MultiPolygon`.
- Thứ tự tọa độ là `[longitude, latitude]`.
- Database dùng MySQL spatial SRID 4326 với axis order `long-lat`.
- Polygon holes được giữ nguyên. Hole topology không được chỉnh trực tiếp bằng chuột; thay đổi qua
  GeoJSON và backend validation.
- Import vào editor chỉ thay đổi state bản nháp và có thể undo.
- Batch import nhiều feature phải qua preview và commit rõ ràng.
- Người dùng chỉ nhận phiên bản đã phát hành, chưa lưu trữ, đúng thời gian hiệu lực và là phiên bản
  nguồn mới nhất phù hợp.

Chi tiết: [Geometry editor](docs/ui-geometry-editor.md) và
[quy tắc phát hành/tiêu thụ khu vực hạn chế](docs/restricted-zone-publication-and-consumption.md).

## 17. Phân tích chuyến bay

Phân tích chạy bất đồng bộ bằng BullMQ. API chụp snapshot input bất biến gồm phiên bản lộ trình,
drone, pin, thời gian, rule và provider context trước khi enqueue. Worker lần lượt xử lý:

- geometry và timeline lộ trình;
- giao cắt/khoảng cách tới khu vực hạn chế;
- thời tiết tại Home Point và các điểm đại diện;
- địa hình và độ cao tương đối ở mức ước tính MVP;
- mức tiêu thụ pin và pin dự phòng;
- hard rules, findings, điểm an toàn và độ tin cậy.

Kết quả có thể là blocker, warning hoặc ứng viên sẵn sàng. Blocker luôn ưu tiên hơn điểm số. Độ tin
cậy được tính riêng; dữ liệu provider thiếu, stale hoặc coverage thấp không được biến thành giá trị
giả. Người dùng phải lưu kế hoạch trước khi phân tích và kết quả cũ không còn hiện hành sau khi input
thay đổi.

Weather và elevation hiện dùng Open-Meteo. Dữ liệu terrain dựa trên Copernicus DEM GLO-90 qua
provider, không phải khảo sát địa hình, mô hình chướng ngại vật hoặc dữ liệu hàng không được chứng
nhận.

## 18. Nhật ký chuyến bay và bảo mật tệp

CSV upload đi qua pipeline:

```text
Upload có giới hạn
→ Lưu vào quarantine bucket/prefix
→ Enqueue malware scan
→ ClamAV trả CLEAN
→ Chuyển sang trusted storage
→ Enqueue parse/normalize
→ Tính actual metrics
→ So sánh với prediction
```

Setup local chuẩn dùng `FLIGHT_LOG_MALWARE_SCANNER_MODE=CLAMAV` và container ClamAV thật. Nếu biến
mode bị bỏ trong development, code fallback sang `DETERMINISTIC_TEST`; adapter này chỉ phục vụ
test/verifier có kiểm soát và **không phải antivirus thật**. Production validation bắt buộc
`CLAMAV` và không fallback khi daemon lỗi.

Tệp nhiễm hoặc scan lỗi không được parse. Pipeline lưu provenance scanner giới hạn, không trả raw
object key, threat signature hoặc response của scanner cho người dùng.

Chi tiết: [Malware scanning](docs/flight-log-malware-scanning.md) và
[CSV MVP schema](docs/flight-log-csv-mvp-v1.md).

## 19. Trạng thái và giới hạn hiện tại

- Source hiện có các workflow MVP chính cho người dùng và Admin; milestone M15 về nghiệm thu,
  tài liệu release và phát hành vẫn chưa hoàn tất trong task tracker.
- Weather/elevation phụ thuộc provider bên ngoài và có thể timeout, thiếu coverage hoặc stale.
- Map style/tile mặc định cần kết nối mạng.
- Geolocation cần người dùng cấp quyền; production cần secure context HTTPS, còn localhost được
  trình duyệt hỗ trợ cho phát triển.
- Dữ liệu khu vực hạn chế seed là giả lập. Repository chưa cung cấp nguồn pháp lý chính thức cho
  Việt Nam; operator/Admin phải quản lý nguồn và thời hạn dữ liệu.
- Ước tính pin, địa hình, Safety Score và trạng thái Sẵn sàng chỉ hỗ trợ lập kế hoạch.
- ClamAV cần daemon và chữ ký sẵn sàng. Test scanner không cung cấp bảo vệ thực tế.
- Worker chạy cùng API trong MVP, chưa tách thành deployment độc lập.
- Template Media hiện hỗ trợ ảnh tĩnh; chưa có video hoặc ảnh gắn riêng cho từng POI.
- Chưa có recommendation/trending/nearby, creator profile, helpful vote, creator reply, appeal,
  notification hoặc auto/AI moderation. Report cần quyết định rõ ràng của Admin.
- Release cần chạy đầy đủ validation tự động và manual QA trên browser/device mục tiêu.
- SkyRoute không điều khiển aircraft, không tối ưu route tự động và không tự phê duyệt chuyến bay.

## 20. Tài liệu

### Nguồn sự thật

- [Nguyên tắc dự án](docs/constitution.md)
- [Đặc tả sản phẩm và MVP](docs/spec.md)
- [Kế hoạch kiến trúc](docs/plan.md)
- [Task tracker](docs/tasks.md)
- [Project Context Handoff](PROJECT_CONTEXT_HANDOFF.md)
- [Project Functional Inventory](PROJECT_FUNCTIONAL_INVENTORY.md)

### Nghiệp vụ và vận hành

- [Cấu hình environment](docs/environment-configuration.md)
- [Audit luồng lập kế hoạch bay](docs/flight-planning-end-to-end-audit.md)
- [Weather provider](docs/m7-weather-provider.md)
- [Terrain foundation](docs/m8-terrain-foundation.md)
- [Place search and geocoding](docs/place-search-geocoding.md)
- [Battery formula](docs/m9-battery-formula-foundation.md)
- [Safety Rule administration](docs/safety-rule-administration.md)
- [Restricted Zone administration](docs/restricted-zone-administration.md)
- [Flight Log và analysis linking](docs/flight-log-analysis-linking.md)
- [Flight Plan Template Core và các phase mở rộng](docs/flight-plan-template-core.md)
- [Template metrics và UX hardening](docs/m19-template-metrics-ux-hardening.md)
- [Runtime resilience và observability](docs/m14-runtime-resilience-observability.md)
- [Security baseline](docs/m14-security-baseline.md)
- [Backend clean code, architecture và performance audit](docs/backend-clean-code-architecture-performance-audit.md)

### Frontend và dữ liệu không gian

- [Frontend product UI/UX audit](docs/frontend-product-ui-ux-audit.md)
- [Clean code và frontend duplication audit](docs/clean-code-and-frontend-duplication-audit.md)
- [Form validation UI](docs/form-validation-ui-guidelines.md)
- [Admin contextual help](docs/admin-contextual-help-guidelines.md)
- [Restricted Zone publication](docs/restricted-zone-publication-and-consumption.md)
- [Restricted Zone map loading](docs/flight-plan-map-restricted-zone-loading.md)
- [Geometry editor](docs/ui-geometry-editor.md)
- [SEO và indexing](docs/seo-and-indexing-strategy.md)

## 21. Troubleshooting

### Frontend không gọi được API

Kiểm tra `NEXT_PUBLIC_API_BASE_URL` trong `apps/web/.env.local`, `WEB_ORIGIN` trong
`apps/api/.env`, API có chạy ở cổng cấu hình hay không và browser Network/Console. Sau khi đổi
`NEXT_PUBLIC_*`, restart Next.js vì các giá trị được đọc tại build/start.

### MySQL không kết nối được hoặc migration lỗi

Chạy `pnpm infra:ps`, đối chiếu `DB_*` với `MYSQL_*`, kiểm tra cổng host rồi chạy
`pnpm migration:show` và `pnpm migration:run`. Không bật TypeORM `synchronize`.

### Redis hoặc queue chưa sẵn sàng

Kiểm tra Redis bằng `pnpm infra:ps` và xem log bằng `pnpm infra:logs`. Analysis, distributed rate
limit và background jobs cần Redis. API không nên giả vờ xử lý thành công khi queue unavailable.

### Bản đồ không hiển thị

Kiểm tra `NEXT_PUBLIC_MAP_STYLE_URL`, network request tới style/tile/glyph/sprite, kích thước
container và response API khu vực hạn chế. Không hardcode token hoặc sửa CSP mà chưa xác định origin
cần thiết.

### Geolocation bị từ chối

Cho phép quyền vị trí trong trình duyệt. Geolocation thường yêu cầu HTTPS hoặc localhost. Người dùng
vẫn có thể nhập/chọn tọa độ trên bản đồ khi không cấp quyền.

### Phân tích đứng ở 0% hoặc không cập nhật

Kiểm tra API, Redis, `ANALYSIS_WORKER_ENABLED`, queue health và SSE request. Frontend có polling dự
phòng nhưng không thể hoàn thành job nếu worker bị tắt.

### Upload CSV không được xử lý

Kiểm tra MinIO, bucket initialization, ClamAV readiness, scan/processing worker và Redis. Tệp chỉ
được parse sau verdict CLEAN. Lần đầu khởi động ClamAV có thể cần chờ tải chữ ký.

### Health hoặc readiness trả 503

`/health` kiểm tra API, MySQL và Redis. `/health/ready` còn phản ánh dependency vận hành bắt buộc.
Dùng `pnpm infra:ps` và `pnpm infra:logs` để tìm service chưa healthy.

## 22. Đóng góp và quy ước phát triển

Repository chưa có `CONTRIBUTING.md`. Khi thay đổi dự án:

- đọc `AGENTS.md`, `docs/constitution.md`, `docs/spec.md`, `docs/plan.md` và task liên quan;
- không thay đổi nghiệp vụ nếu chưa cập nhật/đối chiếu spec;
- giữ TypeScript strict, validation backend, RBAC và ownership;
- dùng migration cho schema, không bật `synchronize`;
- chạy format, lint, typecheck, tests và build phù hợp trước khi gửi thay đổi;
- cập nhật tài liệu khi workflow, API hoặc environment contract thay đổi.

## 23. Giấy phép

Repository hiện chưa có file `LICENSE` và chưa khai báo giấy phép mã nguồn công khai. Không mặc
định coi mã nguồn là MIT hoặc một giấy phép khác.
