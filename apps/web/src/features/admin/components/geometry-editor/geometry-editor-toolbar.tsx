'use client';

import {
  Check,
  Focus,
  Hand,
  MousePointer2,
  Pentagon,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { buttonClass } from '@web/features/admin/components/admin-ui';
import type { GeometryEditorMode } from '@web/features/admin/components/geometry-editor/geometry.types';
import { cn } from '@web/lib/utils';

type ModeAction = Readonly<{
  icon: LucideIcon;
  label: string;
  mode: GeometryEditorMode;
}>;

export function GeometryEditorToolbar({
  canComplete,
  canDeleteVertex,
  canEdit,
  canFit,
  canRedo,
  canUndo,
  hasGeometry,
  mode,
  onComplete,
  onDeleteVertex,
  onFit,
  onModeChange,
  onRedo,
  onUndo,
}: Readonly<{
  canComplete: boolean;
  canDeleteVertex: boolean;
  canEdit: boolean;
  canFit: boolean;
  canRedo: boolean;
  canUndo: boolean;
  hasGeometry: boolean;
  mode: GeometryEditorMode;
  onComplete(): void;
  onDeleteVertex(): void;
  onFit(): void;
  onModeChange(mode: GeometryEditorMode): void;
  onRedo(): void;
  onUndo(): void;
}>) {
  const modeActions: readonly (ModeAction & Readonly<{ disabled?: boolean }>)[] = [
    { icon: Hand, label: 'Di chuyển bản đồ', mode: 'pan' },
    {
      icon: hasGeometry ? Plus : Pentagon,
      label: hasGeometry ? 'Thêm vùng rời' : 'Vẽ khu vực',
      mode: 'draw',
    },
    { disabled: !canEdit, icon: MousePointer2, label: 'Chỉnh sửa hình', mode: 'edit' },
  ];
  return (
    <div
      aria-label="Công cụ chỉnh sửa hình học"
      className="flex max-w-full items-center gap-1 overflow-x-auto border-b bg-background/95 p-2"
      role="toolbar"
    >
      {modeActions.map(({ disabled, icon: Icon, label, mode: actionMode }) => (
        <button
          aria-pressed={mode === actionMode}
          className={cn(
            buttonClass,
            'shrink-0 px-2.5',
            mode === actionMode &&
              'border-primary bg-accent text-accent-foreground hover:bg-accent/80',
          )}
          disabled={disabled}
          key={actionMode}
          onClick={() => onModeChange(actionMode)}
          title={label}
          type="button"
        >
          <Icon aria-hidden="true" className="size-4" />
          <span className="hidden xl:inline">{label}</span>
        </button>
      ))}
      <span aria-hidden="true" className="mx-1 h-7 w-px shrink-0 bg-border" />
      <button
        className={cn(buttonClass, 'shrink-0 px-2.5')}
        disabled={!canDeleteVertex}
        onClick={onDeleteVertex}
        title="Xóa đỉnh đã chọn"
        type="button"
      >
        <Trash2 aria-hidden="true" className="size-4" />
        <span className="hidden xl:inline">Xóa đỉnh đã chọn</span>
      </button>
      {mode === 'draw' ? (
        <button
          className={cn(buttonClass, 'shrink-0 px-2.5')}
          disabled={!canComplete}
          onClick={onComplete}
          title="Hoàn tất đa giác"
          type="button"
        >
          <Check aria-hidden="true" className="size-4" />
          <span className="hidden xl:inline">Hoàn tất</span>
        </button>
      ) : null}
      <span aria-hidden="true" className="mx-1 h-7 w-px shrink-0 bg-border" />
      <button
        className={cn(buttonClass, 'shrink-0 px-2.5')}
        disabled={!canUndo}
        onClick={onUndo}
        title="Hoàn tác (Ctrl+Z)"
        type="button"
      >
        <Undo2 aria-hidden="true" className="size-4" />
        <span className="hidden 2xl:inline">Hoàn tác</span>
      </button>
      <button
        className={cn(buttonClass, 'shrink-0 px-2.5')}
        disabled={!canRedo}
        onClick={onRedo}
        title="Làm lại (Ctrl+Shift+Z)"
        type="button"
      >
        <Redo2 aria-hidden="true" className="size-4" />
        <span className="hidden 2xl:inline">Làm lại</span>
      </button>
      <button
        className={cn(buttonClass, 'ml-auto shrink-0 px-2.5')}
        disabled={!canFit}
        onClick={onFit}
        title="Căn vừa khu vực"
        type="button"
      >
        <Focus aria-hidden="true" className="size-4" />
        <span className="hidden xl:inline">Căn vừa khu vực</span>
      </button>
    </div>
  );
}
