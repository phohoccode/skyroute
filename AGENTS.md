# AGENTS.md

## Tài liệu bắt buộc phải đọc

Trước khi sửa code, phải đọc theo thứ tự:

1. `docs/constitution.md`
2. `docs/spec.md`
3. `docs/plan.md`
4. `docs/tasks.md`

Nếu tài liệu mâu thuẫn, ưu tiên theo thứ tự:

1. `constitution.md`
2. `spec.md`
3. `plan.md`
4. `tasks.md`

Không tự ý thay đổi yêu cầu nghiệp vụ.

## Công nghệ

- Frontend: Next.js, TypeScript
- UI: Tailwind CSS, shadcn/ui
- Forms: React Hook Form, Zod
- Server state: TanStack Query
- Backend: NestJS
- Database: MySQL 8 với spatial types/functions
- ORM: TypeORM
- Database driver: `mysql2`
- Cache và Queue: Redis, BullMQ
- Map: MapLibre GL

## Quy tắc triển khai

- Sử dụng TypeScript strict mode.
- Không sử dụng `any` nếu không có lý do rõ ràng.
- Không hardcode secret, API key hoặc URL môi trường.
- Không tự ý thêm dependency nếu chức năng hiện tại chưa cần.
- Không sửa file ngoài phạm vi task.
- Mọi quyền truy cập phải được kiểm tra ở backend.
- Không chỉ bảo vệ route ở frontend.
- Dữ liệu của user phải được giới hạn theo ownership.
- Không xóa cứng dữ liệu đã được dùng trong report.
- Thay đổi route phải làm analysis cũ thành outdated.
- Safety Score phải có reason code và dữ liệu nguồn.
- Trạng thái Blocked không được thay thế bằng điểm số thấp.

## Quy trình mỗi task

Trước khi code:

1. Đọc task tương ứng trong `docs/tasks.md`.
2. Đọc lại phần liên quan trong `docs/spec.md`.
3. Kiểm tra code hiện tại.
4. Xác định file cần tạo hoặc sửa.
5. Kiểm tra dependency và database liên quan.

Sau khi code:

1. Chạy formatter.
2. Chạy lint.
3. Chạy type-check.
4. Chạy test liên quan.
5. Đối chiếu acceptance criteria.
6. Cập nhật trạng thái task nếu đã hoàn thành.

## Không được làm

- Không triển khai chức năng Giai đoạn 2 khi task đang thuộc MVP.
- Không tự ý thay đổi schema đã thống nhất.
- Không bỏ qua validation backend.
- Không tự động cho phép Flight Plan chuyển sang READY khi có blocker.
- Không mô tả kết quả pin hoặc Safety Score là đảm bảo an toàn tuyệt đối.
- Không tự ý thay đổi UI system hoặc kiến trúc tổng thể.
