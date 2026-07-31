import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@web/components/ui/dialog';

function DialogHarness() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button">Mở chỉnh sửa</button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Chỉnh sửa kế hoạch</DialogTitle>
          <DialogDescription>Cập nhật tên hiển thị của kế hoạch bay.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <label htmlFor="dialog-name">Tên kế hoạch</label>
          <input id="dialog-name" />
        </DialogBody>
        <DialogFooter>
          <button type="button">Lưu</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FullscreenDialogHarness() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button">Mở phân tích</button>
      </DialogTrigger>
      <DialogContent closeLabel="Đóng bảng phân tích" size="fullscreen">
        <DialogHeader>
          <DialogTitle>Phân tích chuyến bay</DialogTitle>
          <DialogDescription>Trạng thái và kết quả phân tích.</DialogDescription>
        </DialogHeader>
        <DialogBody data-testid="fullscreen-dialog-body">Nội dung dài</DialogBody>
        <DialogFooter>
          <button type="button">Hoàn tất</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PendingConfirmationHarness({ confirm }: Readonly<{ confirm(): void }>) {
  const [open, setOpen] = useState(true);
  const [pending, setPending] = useState(false);
  return (
    <ConfirmationDialog
      actionLabel="Lưu trữ kế hoạch bay"
      description="Kế hoạch không còn xuất hiện trong danh sách đang hoạt động."
      intent="destructive"
      onConfirm={() => {
        confirm();
        setPending(true);
      }}
      onOpenChange={setOpen}
      open={open}
      pending={pending}
      pendingLabel="Đang lưu trữ..."
      title="Lưu trữ kế hoạch bay?"
    >
      <p>Ngữ cảnh hành động được giữ trong hộp thoại.</p>
    </ConfirmationDialog>
  );
}

function OutcomeConfirmationHarness({ outcome }: Readonly<{ outcome: 'error' | 'success' }>) {
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  return (
    <ConfirmationDialog
      actionLabel="Lưu trữ kế hoạch bay"
      description="Kế hoạch không còn xuất hiện trong danh sách đang hoạt động."
      intent="destructive"
      onConfirm={() => {
        if (outcome === 'error') setError('Không thể lưu trữ. Hãy thử lại.');
        else setOpen(false);
      }}
      onOpenChange={setOpen}
      open={open}
      title="Lưu trữ kế hoạch bay?"
    >
      {error === null ? null : <p role="alert">{error}</p>}
    </ConfirmationDialog>
  );
}

describe('shared dialog foundation', () => {
  it('portals a viewport-centered dialog with linked title, description, and fixed overlay', async () => {
    render(<DialogHarness />);
    const trigger = screen.getByRole('button', { name: 'Mở chỉnh sửa' });
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Chỉnh sửa kế hoạch' });
    const overlay = document.querySelector<HTMLElement>('.ui-dialog-overlay');
    expect(document.body).toContainElement(dialog);
    expect(dialog.closest('#root')).toBeNull();
    expect(dialog).toHaveClass('fixed', 'left-1/2', 'top-1/2', 'z-50', 'max-h-[calc(100dvh-2rem)]');
    expect(overlay).toHaveClass('fixed', 'inset-0', 'z-40', 'bg-black/45');
    expect(dialog).toHaveAccessibleDescription('Cập nhật tên hiển thị của kế hoạch bay.');
    await waitFor(() => expect(screen.getByLabelText('Tên kế hoạch')).toHaveFocus());
    await waitFor(() => expect(document.body).toHaveAttribute('data-scroll-locked', '1'));
  });

  it('closes with Escape and restores focus to its trigger', async () => {
    render(<DialogHarness />);
    const trigger = screen.getByRole('button', { name: 'Mở chỉnh sửa' });
    fireEvent.click(trigger);
    await screen.findByRole('dialog');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('uses one scrolling body in a mobile fullscreen and desktop inset dialog', () => {
    render(<FullscreenDialogHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở phân tích' }));

    const dialog = screen.getByRole('dialog', { name: 'Phân tích chuyến bay' });
    expect(dialog).toHaveClass(
      'h-[100dvh]',
      'max-h-[100dvh]',
      'w-screen',
      'max-w-none',
      'rounded-none',
      'sm:h-[calc(100dvh-2rem)]',
      'sm:w-[calc(100vw-2rem)]',
      'sm:rounded-md',
    );
    expect(screen.getByTestId('fullscreen-dialog-body')).toHaveClass(
      'min-h-0',
      'flex-1',
      'overflow-y-auto',
    );
    expect(screen.getByRole('button', { name: 'Đóng bảng phân tích' })).toBeInTheDocument();
  });

  it('closes a regular dialog when the user interacts outside it', async () => {
    render(<DialogHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở chỉnh sửa' }));
    await screen.findByRole('dialog');

    const overlay = document.querySelector<HTMLElement>('.ui-dialog-overlay');
    expect(overlay).not.toBeNull();
    fireEvent.pointerDown(overlay!);
    fireEvent.click(overlay!);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('focuses cancel instead of the destructive action and keeps pending work open', async () => {
    const confirm = vi.fn();
    render(<PendingConfirmationHarness confirm={confirm} />);

    const cancel = screen.getByRole('button', { name: 'Hủy' });
    await waitFor(() => expect(cancel).toHaveFocus());
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Lưu trữ kế hoạch bay' })).toHaveFocus();
    cancel.focus();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ kế hoạch bay' }));

    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đang lưu trữ...' })).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('uses a mobile-first footer without changing logical cancel/action order', () => {
    render(<PendingConfirmationHarness confirm={vi.fn()} />);
    const footer = screen.getByRole('button', { name: 'Hủy' }).parentElement;
    expect(footer).toHaveClass('flex-col-reverse', 'sm:flex-row', 'sm:justify-end');
    const labels = Array.from(footer?.querySelectorAll('button') ?? []).map(
      (item) => item.textContent,
    );
    expect(labels).toEqual(['Hủy', 'Lưu trữ kế hoạch bay']);
  });

  it('keeps a safe error in context and closes only after a successful action', async () => {
    const errorHarness = render(<OutcomeConfirmationHarness outcome="error" />);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ kế hoạch bay' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Không thể lưu trữ. Hãy thử lại.');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    errorHarness.unmount();
    render(<OutcomeConfirmationHarness outcome="success" />);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ kế hoạch bay' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });
});
