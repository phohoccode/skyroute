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

const modeActions: readonly ModeAction[] = [
  { icon: Hand, label: 'Di chuyển bản đồ', mode: 'pan' },
  { icon: Pentagon, label: 'Vẽ đa giác', mode: 'draw' },
  { icon: MousePointer2, label: 'Chỉnh sửa', mode: 'edit' },
  { icon: Trash2, label: 'Xóa đỉnh', mode: 'delete-vertex' },
];

export function GeometryEditorToolbar({
  canComplete,
  canFit,
  canRedo,
  canUndo,
  mode,
  onAddPolygon,
  onComplete,
  onFit,
  onModeChange,
  onRedo,
  onUndo,
}: Readonly<{
  canComplete: boolean;
  canFit: boolean;
  canRedo: boolean;
  canUndo: boolean;
  mode: GeometryEditorMode;
  onAddPolygon(): void;
  onComplete(): void;
  onFit(): void;
  onModeChange(mode: GeometryEditorMode): void;
  onRedo(): void;
  onUndo(): void;
}>) {
  return (
    <div
      aria-label="Công cụ chỉnh sửa hình học"
      className="flex max-w-full items-center gap-1 overflow-x-auto border-b bg-background/95 p-2"
      role="toolbar"
    >
      {modeActions.map(({ icon: Icon, label, mode: actionMode }) => (
        <button
          aria-pressed={mode === actionMode}
          className={cn(
            buttonClass,
            'shrink-0 px-2.5',
            mode === actionMode &&
              'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
          )}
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
        onClick={onAddPolygon}
        title="Thêm đa giác"
        type="button"
      >
        <Plus aria-hidden="true" className="size-4" />
        <span className="hidden xl:inline">Thêm đa giác</span>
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
        title="Căn vừa hình học"
        type="button"
      >
        <Focus aria-hidden="true" className="size-4" />
        <span className="hidden xl:inline">Căn vừa</span>
      </button>
    </div>
  );
}
