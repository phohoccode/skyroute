# Hệ thống hộp thoại giao diện

## Chọn component

- Dùng `Dialog` cho form, editor, import/preview và nội dung cần người dùng tương tác mà không phải xác nhận một hậu quả quan trọng.
- Dùng `ConfirmationDialog` (dựa trên `AlertDialog`) cho lưu trữ, khóa, phát hành, bỏ thay đổi và các hành động cần xác nhận rõ hậu quả.
- Dùng `Sheet` cho điều hướng/drawer di động. Không dùng Sheet thay cho form dialog chỉ vì màn hình nhỏ.
- Không dùng `window.confirm`, tự khai báo `role="dialog"`, hoặc tạo overlay ở feature/page.

## Portal và stacking

`Dialog`, `AlertDialog` và `Sheet` luôn dùng Radix Portal mặc định vào `document.body`. Không truyền portal container thuộc page, card, table, sidebar hoặc `<main>`.

Scale z-index:

| Layer | Z-index |
| ----- | ------- |
| Nội dung/map-local controls | `0-10` |
| Header/landing navigation | `20` |
| Top loader | `30` |
| Overlay dialog/sheet | `40` |
| Dialog/sheet content và skip link | `50` |
| Toast tương lai | `60` |

Không dùng arbitrary z-index lớn để chữa stacking context. Nếu modal bị giới hạn bởi `transform`, `overflow` hoặc shell, kiểm tra Portal trước.

## Overlay và content

- Overlay chuẩn: `fixed inset-0 z-40 bg-black/45`.
- Content chuẩn: fixed giữa viewport, `w-[calc(100%-2rem)]`, `max-h-[calc(100dvh-2rem)]`, `z-50`.
- Header và footer là `shrink-0`; `DialogBody` là vùng `min-h-0 flex-1 overflow-y-auto`.
- Không truyền chuỗi `className` dài để tạo width riêng. Dùng `size`: `sm`, `md`, `lg`, `xl`, hoặc `fullscreen-mobile`.
- Dùng `scroll="content"` mặc định. `scroll="page"` chỉ dành cho nội dung ngắn không có footer cần giữ cố định.

## Responsive

- Dialog luôn chừa 1rem mỗi cạnh viewport; variant `fullscreen-mobile` được phép phủ màn hình nhỏ.
- Footer dùng một cột trên mobile và hàng ngang từ `sm`; thứ tự DOM luôn là Hủy trước, action sau.
- Button có touch target tối thiểu 44px.
- Title được phép wrap; close button có vùng riêng và `aria-label="Đóng"`.
- Nội dung dài phải nằm trong `DialogBody`, không tạo scroll container lồng tùy ý.

## Focus và keyboard

- Radix quản lý focus trap, inert background, Escape và restore focus.
- Dialog form mặc định focus trường đầu tiên; không đặt positive `tabIndex`.
- `ConfirmationDialog` đặt nút Hủy trước action trong DOM, vì vậy destructive action không nhận focus ban đầu.
- Escape và click ngoài đóng dialog thường. AlertDialog không đóng khi click ngoài.
- Khi pending, chặn Escape/dismiss, disable Hủy và action, giữ dialog mở.
- Sau success, consumer cập nhật state để đóng dialog. Radix restore focus về trigger nếu trigger còn tồn tại.
- Nếu mutation làm trigger biến mất, feature phải chủ động focus heading hoặc vùng dữ liệu cập nhật gần nhất.

## ARIA

- Mọi Dialog phải có `DialogTitle` và `DialogDescription`.
- Mọi ConfirmationDialog bắt buộc truyền `title` và `description`; TypeScript kiểm tra contract này.
- Close button chỉ dùng icon phải có accessible name `Đóng`.
- Không ẩn title/description chỉ vì đã có text tương tự ở page phía sau.
- Error mutation dùng `role="alert"`, nội dung an toàn, không render raw API payload.

## Pending, error và success

- Action label phải cụ thể: `Lưu trữ kế hoạch bay`, `Khóa người dùng`, `Xuất bản quy tắc`.
- Pending label phải mô tả thao tác: `Đang lưu trữ...`, `Đang khóa...`, `Đang xuất bản...`.
- Không đóng dialog trước khi mutation thành công và không cho submit lặp.
- Khi lỗi, giữ dialog mở, giữ dữ liệu form, hiển thị error đã normalize trong body và cho phép thử lại.
- Khi success, consumer invalidate đúng query rồi đóng dialog theo flow hiện có.

## Animation

- Overlay fade và content fade/scale dùng 200ms khi mở, 140ms khi đóng.
- Sheet slide nhẹ, không bounce và không dùng `transition-all`.
- `prefers-reduced-motion: reduce` tắt toàn bộ animation dialog/sheet.
- Animation không trì hoãn focus hoặc callback mutation.

## Ví dụ

```tsx
<ConfirmationDialog
  actionLabel="Lưu trữ kế hoạch bay"
  description="Kế hoạch không còn xuất hiện trong danh sách đang hoạt động."
  intent="destructive"
  onConfirm={() => archive.mutate(id)}
  onOpenChange={setOpen}
  open={open}
  pending={archive.isPending}
  pendingLabel="Đang lưu trữ..."
  title={`Lưu trữ ${name}?`}
>
  {archive.isError ? <SafeError error={archive.error} /> : null}
</ConfirmationDialog>
```

## Pattern bị cấm

- `fixed inset-0` hoặc `absolute inset-0` để dựng modal trong feature/page.
- Direct import Radix Dialog/AlertDialog ngoài `components/ui`.
- Browser-native confirm/alert/prompt.
- Modal mount trong main scroll region.
- Autofocus destructive action, positive `tabIndex`, `transition-all`, hoặc z-index cực lớn.
- Đóng dialog trước success; chỉ báo lỗi bằng toast khi ngữ cảnh hành động đang ở dialog.

