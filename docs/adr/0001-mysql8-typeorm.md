# ADR 0001 — Sử dụng MySQL 8 và TypeORM

## Trạng thái

Accepted — 19/07/2026.

## Bối cảnh

SkyRoute chưa có source code hoặc dữ liệu cần migration. Database phải hỗ trợ dữ liệu quan hệ, JSON, transaction, ràng buộc toàn vẹn và phép toán không gian cho waypoint, route và vùng hạn chế.

## Quyết định

- Database chính là MySQL 8 với storage engine InnoDB, charset `utf8mb4` và spatial types/functions.
- NestJS truy cập database qua TypeORM và driver `mysql2`.
- Primary key dùng `BIGINT UNSIGNED AUTO_INCREMENT`; foreign key dùng `BIGINT UNSIGNED` và được tạo index.
- Timestamp nghiệp vụ dùng `DATETIME(3)`, lưu UTC; soft delete dùng `archivedAt` nullable.
- Snapshot, metadata và cấu hình có schema/version dùng MySQL `JSON`; collection cần truy vấn dùng bảng quan hệ.
- Geometry dùng SRID 4326. `RestrictedZone.geometry` là `MULTIPOLYGON NOT NULL SRID 4326` có spatial index; Polygon input được chuẩn hóa thành MultiPolygon.
- Mọi thay đổi schema được quản lý bằng TypeORM migration; production không dùng `synchronize: true`.

## Hệ quả

- Kiến trúc NestJS module, API và nghiệp vụ không thay đổi.
- ID `BIGINT` được biểu diễn dạng string tại API boundary để tránh giới hạn số nguyên an toàn của JavaScript.
- Persistence adapter phải thống nhất GeoJSON `[longitude, latitude]` với axis order của MySQL và có integration test trên MySQL thật.
- Hạ tầng local/CI/production phải cung cấp MySQL 8 có InnoDB, JSON, SRID 4326 và spatial index.
- Không cần migration dữ liệu vì dự án chưa có database hoặc source code.
