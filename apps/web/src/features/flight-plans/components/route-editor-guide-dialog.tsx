import type { RefObject } from 'react';

import { buttonStyles } from '@web/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';

type RouteEditorGuideDialogProps = Readonly<{
  onOpenChange(open: boolean): void;
  open: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
}>;

export function RouteEditorGuideDialog({
  onOpenChange,
  open,
  triggerRef,
}: RouteEditorGuideDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel="Đóng hướng dẫn tạo lộ trình"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus({ preventScroll: true });
        }}
        size="md"
      >
        <DialogHeader>
          <DialogTitle>Hướng dẫn tạo lộ trình</DialogTitle>
          <DialogDescription>
            Chọn điểm xuất phát và thêm các điểm hành trình theo thứ tự drone sẽ bay.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ol className="space-y-4 text-sm">
            <li>
              <p className="font-medium">1. Chọn điểm xuất phát</p>
              <p className="mt-1 text-muted-foreground">
                Dùng vị trí hiện tại hoặc chọn một vị trí khác trên bản đồ. Đây cũng là vị trí drone
                quay về sau khi hoàn thành lộ trình.
              </p>
            </li>
            <li>
              <p className="font-medium">2. Thêm điểm hành trình</p>
              <p className="mt-1 text-muted-foreground">
                Chọn “Thêm điểm hành trình trên bản đồ”, sau đó nhấp vào các vị trí drone cần đi
                qua.
              </p>
            </li>
            <li>
              <p className="font-medium">3. Chỉnh sửa điểm</p>
              <p className="mt-1 text-muted-foreground">
                Chọn marker hoặc mở bảng Điểm hành trình để sửa tọa độ, độ cao, tốc độ và thời gian
                bay treo.
              </p>
            </li>
            <li>
              <p className="font-medium">4. Sắp xếp hoặc xóa</p>
              <p className="mt-1 text-muted-foreground">
                Dùng các nút di chuyển lên, di chuyển xuống hoặc xóa trong bảng Điểm hành trình.
              </p>
            </li>
            <li>
              <p className="font-medium">5. Lưu kế hoạch</p>
              <p className="mt-1 text-muted-foreground">
                Kiểm tra lộ trình rồi lưu trước khi bắt đầu phân tích chuyến bay.
              </p>
            </li>
          </ol>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <button className={buttonStyles({ variant: 'primary' })} type="button">
              Đã hiểu
            </button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
