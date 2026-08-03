# SkyRoute SEO and Indexing Strategy

## 1. Mục tiêu

SkyRoute dùng SEO cho nội dung công khai có giá trị tìm kiếm, không cho các công cụ tìm kiếm lập
chỉ mục dữ liệu xác thực, workspace hoặc quản trị. Repository hiện chỉ có một trang công khai hoàn
chỉnh là landing page `/`.

Nền tảng hiện tại là Next.js `16.2.10`, App Router và Metadata API. Giao diện dùng tiếng Việt với
`html[lang="vi"]`; Open Graph dùng locale `vi_VN`.

SEO không thay thế authentication, authorization, ownership check, middleware hoặc API guards.

## 2. Domain và environment

Nguồn cấu hình duy nhất là `apps/web/src/lib/site-config.ts`:

```dotenv
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_ALLOW_INDEXING=false
```

`NEXT_PUBLIC_SITE_URL` được trim, chuẩn hóa về origin và loại path/query/hash. Indexing chỉ bật khi
giá trị cờ đúng bằng `true` và site URL là HTTPS công khai. Cấu hình fail khi bật indexing nhưng URL
thiếu, sai định dạng, chứa credential, dùng HTTP hoặc localhost.

| Environment | Site URL | Allow indexing | Kết quả |
| --- | --- | --- | --- |
| Local | `http://localhost:3000` | `false` | Toàn site noindex; robots disallow `/`; sitemap rỗng |
| Staging/preview | HTTPS deployment URL | `false` | Toàn site noindex; không quảng bá sitemap |
| Main production | HTTPS canonical origin | `true` | Chỉ `/` được index và đưa vào sitemap |

Không suy luận indexability từ `NODE_ENV=production`, vì preview build cũng là production build.
Production domain chưa có trong repository; deployment owner phải cung cấp origin HTTPS chính thức.
Không hardcode domain ví dụ và không lấy host thiếu kiểm soát từ request.

## 3. Route inventory

| Route/prefix | Index | Sitemap | Robots | Lý do |
| ------------ | ----: | ------: | ------ | ----- |
| `/` | Có điều kiện | Có điều kiện | index/follow ở main production | Landing công khai có nội dung hoàn chỉnh |
| `/login` | Không | Không | noindex/nofollow | Route xác thực |
| `/register` | Không | Không | noindex/nofollow | Route tạo tài khoản |
| `/dashboard` | Không | Không | noindex/nofollow | Dữ liệu theo tài khoản |
| `/drones` | Không | Không | noindex/nofollow | Drone và pin của người dùng |
| `/flight-plans` | Không | Không | noindex/nofollow | Danh sách kế hoạch riêng tư |
| `/flight-plans/new` | Không | Không | noindex/nofollow | Wizard nội bộ |
| `/flight-plans/[id]` | Không | Không | noindex/nofollow | ID, route và tọa độ riêng tư |
| `/flight-plans/[id]/report` | Không | Không | noindex/nofollow | Analysis và Safety Score riêng tư |
| `/flight-logs` | Không | Không | noindex/nofollow | Log thuộc tài khoản |
| `/flight-logs/[id]` | Không | Không | noindex/nofollow | Log động thuộc tài khoản |
| `/settings/security` | Không | Không | noindex/nofollow | Thiết lập tài khoản |
| `/forbidden` | Không | Không | noindex/nofollow | Trạng thái quyền truy cập |
| `/admin` | Không | Không | noindex/nofollow | Dashboard quản trị |
| `/admin/users` | Không | Không | noindex/nofollow | Dữ liệu người dùng |
| `/admin/users/[id]` | Không | Không | noindex/nofollow | Dữ liệu user động |
| `/admin/drone-models` | Không | Không | noindex/nofollow | Catalog quản trị |
| `/admin/drone-models/[id]` | Không | Không | noindex/nofollow | Chi tiết catalog nội bộ |
| `/admin/restricted-zones` | Không | Không | noindex/nofollow | Quản trị vùng hạn chế |
| `/admin/restricted-zones/[id]` | Không | Không | noindex/nofollow | Geometry và nguồn nội bộ |
| `/admin/safety-rules` | Không | Không | noindex/nofollow | Quản trị rule |
| `/admin/safety-rules/[id]` | Không | Không | noindex/nofollow | Rule/version nội bộ |
| `/admin/audit` | Không | Không | noindex/nofollow | Audit log nhạy cảm |
| `/admin/audit/[id]` | Không | Không | noindex/nofollow | Before/after và actor nội bộ |
| 404/global error | Không | Không | noindex | Không phải nội dung tìm kiếm |

"Có điều kiện" nghĩa là chỉ main production với cấu hình explicit mới index. Repository không có
route public độc lập như `/about`, `/features`, `/privacy`, `/terms`, `/help`, `/docs` hoặc
`/contact`; không tạo URL sitemap cho route không tồn tại.

## 4. Trang được index

Chỉ landing page `/` được index khi main production bật cờ. Metadata:

- Title: `SkyRoute - Lập kế hoạch và đánh giá chuyến bay drone`.
- Description: mô tả lập lộ trình và kiểm tra pin, thời tiết, địa hình, khu vực hạn chế.
- Canonical: site root.
- Open Graph: website, `vi_VN`, site name, canonical URL và social image local.
- Twitter: `summary_large_image`.
- Structured data: `WebSite`.

Landing render từ server, có một H1 `SkyRoute`, main/nav landmarks, CTA bằng link và disclaimer vận
hành. Nội dung không tuyên bố bảo đảm an toàn hay phê duyệt pháp lý.

## 5. Trang không được index

Auth, workspace, dynamic private pages, admin và error pages đều noindex. Metadata dùng nhãn chung,
không chứa email, user name, plan/log/admin ID, tên kế hoạch, tọa độ, drone, analysis, Safety Score,
actor hoặc internal reason code.

Root mặc định noindex để route mới chưa audit không vô tình trở thành indexable.

## 6. Metadata mặc định

Root layout cung cấp:

- `metadataBase`;
- application name;
- default title và template `%s | SkyRoute`;
- description;
- manifest;
- default `noindex, nofollow`;
- viewport color scheme và theme colors theo Viewport API.

Root không khai báo Open Graph/Twitter mặc định để private route không kế thừa social preview.
Landing page khai báo social metadata tại public boundary.

## 7. Canonical

Chỉ landing có self-canonical `/`. Metadata API kết hợp canonical tương đối với
`NEXT_PUBLIC_SITE_URL` đã kiểm soát. Private/error routes không tạo canonical, đặc biệt không tạo
URL từ dynamic ID hoặc query tracking.

Main production phải cấu hình redirect HTTP sang HTTPS và hostname canonical tại hạ tầng deploy.

## 8. Open Graph và social preview

Landing dùng `public/images/skyroute-hero-aerial.png`, kích thước thực `1717x916`, alt tiếng Việt.
Ảnh là asset local, đủ lớn cho social landscape và không chứa dữ liệu người dùng.

Manifest khai báo tên, mô tả, ngôn ngữ, start URL, display và theme colors. Repository chưa có
favicon/app icon được phê duyệt nên manifest không tham chiếu icon không tồn tại và không tuyên bố
offline capability.

## 9. robots.txt

Main production:

- allow `/`;
- disallow `/admin`, `/dashboard`, `/drones`, `/flight-logs`, `/flight-plans`,
  `/forbidden`, `/login`, `/register`, `/settings`;
- khai báo sitemap bằng absolute canonical URL.

Prefix gốc bao phủ cả route gốc và descendants, không liệt kê dynamic private ID.

Local/staging/preview trả:

```text
User-agent: *
Disallow: /
```

Các môi trường này không khai báo sitemap.

## 10. sitemap.xml

Main production chỉ chứa một entry: canonical site root. Sitemap không chứa auth, workspace, admin,
API, error route hoặc dynamic user content. Không dùng `lastModified`, priority hay change frequency
khi chưa có nguồn cập nhật đáng tin cậy. Local/staging/preview trả sitemap rỗng.

## 11. Structured data

Landing chỉ dùng schema `WebSite` gồm context, type, name, URL, description và language. Không bịa
rating, review, giá, offer, awards hoặc user count. JSON-LD được `JSON.stringify` và escape ký tự
`<` trước khi chèn vào HTML. Không có structured data trên private routes.

## 12. Private route policy

Route group `(app)` áp dụng `noindex, nofollow`, xóa Open Graph/Twitter inheritance và dùng title
chung. `/login` và `/register` cũng có noindex riêng. Auth/route guards hiện tại không thay đổi.

## 13. Admin route policy

Route group `(admin)` áp dụng `noindex, nofollow`, không social preview và dùng title template quản
trị chung. Metadata không đọc database hoặc dữ liệu actor. Admin role boundary và API authorization
không thay đổi.

## 14. Staging và preview policy

Mọi build staging/preview phải giữ `NEXT_PUBLIC_ALLOW_INDEXING=false`, kể cả khi
`NODE_ENV=production`. Kết quả là root robots metadata noindex, landing noindex, robots disallow
toàn site và sitemap rỗng.

## 15. Security limitations

- Robots, noindex và sitemap không cấp hoặc thu hồi quyền truy cập.
- Không đưa private URL vào sitemap.
- Không tạo metadata từ database riêng tư.
- `NEXT_PUBLIC_*` là dữ liệu browser-visible, không được chứa credential.
- Client-bundle verifier tiếp tục quét canary secret; hai biến SEO chỉ chứa public origin và policy.
- Không thay đổi API, nghiệp vụ, auth, authorization hoặc database.

## 16. Tests

`apps/web/test/seo-metadata.spec.ts` kiểm tra URL normalization, fail-fast, landing metadata,
JSON-LD, root/auth/workspace/admin noindex, robots theo môi trường, sitemap không lộ private URL,
social asset và manifest. `apps/web/test/page.spec.tsx` kiểm tra landing content, heading, CTA,
disclaimer và metadata.

Kết quả ngày 2026-08-03:

| Command | Kết quả |
| --- | --- |
| `pnpm format` | Pass |
| `pnpm format:check` | Pass |
| `pnpm lint` | Pass |
| `pnpm typecheck` | Pass cho API và Web |
| Focused SEO/landing tests | Pass, 43/43 |
| `pnpm --filter @skyroute/web build` | Pass, 21 route artifacts |
| Production-index build cô lập | Pass |
| `pnpm verify:m14-client-bundle` | Pass, quét 471 files |
| Full Web tests | 515 pass, 1 baseline failure ngoài SEO |

Failure còn lại là `test/status-badge.spec.tsx`: test kỳ vọng `break-words` nhưng component hiện dùng
`whitespace-nowrap`. Cả source và test này không thay đổi trong SEO diff; không sửa ngoài phạm vi.

## 17. Manual verification

Đã kiểm tra HTTP trên development runtime:

- `/`, `/login`, `/dashboard`, `/admin`: status 200 và `noindex, nofollow`;
- landing có canonical localhost nhưng robots chặn toàn site;
- `/robots.txt`: disallow `/`;
- `/sitemap.xml`: urlset rỗng.

Đã kiểm tra HTML/XML từ production-index artifact với HTTPS test origin:

- landing: `index, follow`, canonical/OG URL tuyệt đối, OG image hợp lệ, Twitter card và JSON-LD;
- login/dashboard/admin: `noindex, nofollow`, không canonical, OG, Twitter hoặc JSON-LD;
- 404 artifact: `noindex`;
- robots khai báo sitemap và disallow đúng private prefixes;
- sitemap chỉ chứa site root.

Browser MCP không có browser runtime trong phiên này, nên chưa có visual QA bằng trình duyệt thật
hoặc kiểm tra social crawler bên ngoài. Test origin chỉ dùng cho artifact verification, không được
ghi vào source hay env file.

## 18. Các quyết định còn thiếu

- Deployment owner phải cung cấp production HTTPS domain trước release.
- Cần asset favicon/app icon được phê duyệt trước khi khai báo icon.
- Khi thêm public content route mới, route vẫn noindex cho đến khi audit và thêm explicit vào sitemap.
- Cần chạy browser QA/social debugger trên deployment thật sau khi domain và TLS sẵn sàng.
