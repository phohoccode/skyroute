'use client';

import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';

import { FileDropzone } from '@web/components/ui/file-dropzone';
import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import { buttonClass, destructiveButtonClass } from '@web/features/admin/components/admin-ui';
import { GeometryCoordinateList } from '@web/features/admin/components/geometry-editor/geometry-coordinate-list';
import {
  createGeometryEditorState,
  geometryEditorReducer,
} from '@web/features/admin/components/geometry-editor/geometry-editor-state';
import { GeometryEditorToolbar } from '@web/features/admin/components/geometry-editor/geometry-editor-toolbar';
import { GeometryInspector } from '@web/features/admin/components/geometry-editor/geometry-inspector';
import {
  deletePolygon,
  deleteVertex,
  geometryFingerprint,
  geometryToEditable,
  moveVertex,
  openRing,
  parseEditableGeoJson,
  polygonHasHoles,
} from '@web/features/admin/components/geometry-editor/geometry-utils';
import { validateRestrictedZoneGeometry } from '@web/features/admin/components/geometry-editor/geometry-validation';
import type {
  GeometryEditorMode,
  LngLatCoordinate,
} from '@web/features/admin/components/geometry-editor/geometry.types';
import { LazyRestrictedZoneMapCanvas } from '@web/features/admin/components/lazy-restricted-zone-map-canvas';
import type { RestrictedZoneMapController } from '@web/features/admin/components/restricted-zone-map-canvas';
import {
  restrictedZoneGeoJsonAcceptedFileTypes,
  restrictedZoneGeoJsonMaxBytes,
} from '@web/features/admin/validation/restricted-zone-file';
import { cn } from '@web/lib/utils';

function modeInstruction(
  mode: GeometryEditorMode,
  hasGeometry: boolean,
  selectedPolygonIndex: number | null,
  selectedPolygonHasHoles: boolean,
): string {
  if (mode === 'pan') return 'Kéo bản đồ để di chuyển khung nhìn.';
  if (mode === 'draw') {
    return hasGeometry
      ? 'Nhấp để vẽ thêm một vùng rời. Nhấp đúp hoặc nhấn Enter để hoàn tất.'
      : 'Nhấp để đặt các đỉnh. Nhấp đúp hoặc nhấn Enter để hoàn tất.';
  }
  if (selectedPolygonIndex === null) return 'Chọn một vùng trên bản đồ để chỉnh sửa.';
  if (selectedPolygonHasHoles) {
    return 'Kéo vùng tô để di chuyển toàn bộ vùng và phần rỗng. Chỉnh cấu trúc phần rỗng bằng GeoJSON.';
  }
  return 'Kéo vùng tô để di chuyển. Kéo đỉnh để chỉnh hình. Kéo điểm giữa cạnh để thêm đỉnh.';
}

export type RestrictedZoneMapEditorProps = Readonly<{
  detailsPanel?: ReactNode;
  geometry: RestrictedZoneGeometry | null;
  onChange?(geometry: RestrictedZoneGeometry | null): void;
  onValidationChange?(valid: boolean): void;
  readOnly?: boolean;
  workspace?: boolean;
}>;

function isTextInput(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

export function RestrictedZoneMapEditor({
  detailsPanel,
  geometry,
  onChange,
  onValidationChange,
  readOnly = false,
  workspace = false,
}: RestrictedZoneMapEditorProps) {
  const [initialGeometryFingerprint] = useState(() => geometryFingerprint(geometry));
  const [state, dispatch] = useReducer(geometryEditorReducer, geometry, createGeometryEditorState);
  const [controller, setController] = useState<RestrictedZoneMapController | null>(null);
  const [canComplete, setCanComplete] = useState(false);
  const [importedFile, setImportedFile] = useState<File | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const validation = useMemo(
    () => validateRestrictedZoneGeometry(state.geometry),
    [state.geometry],
  );
  const polygons = geometryToEditable(state.geometry);
  const selectedPolygonIndex =
    state.selectedPolygonIndex !== null && state.selectedPolygonIndex < polygons.length
      ? state.selectedPolygonIndex
      : null;
  const selectedPolygon =
    selectedPolygonIndex === null ? undefined : polygons[selectedPolygonIndex];
  const selectedVertices = openRing(selectedPolygon?.[0] ?? []);
  const selectedCoordinate =
    state.selectedVertexIndex === null ? undefined : selectedVertices[state.selectedVertexIndex];
  const selectedPolygonHasHoles = polygonHasHoles(selectedPolygon);
  const canDeleteSelectedVertex =
    state.mode === 'edit' &&
    selectedPolygonIndex !== null &&
    state.selectedVertexIndex !== null &&
    !selectedPolygonHasHoles &&
    selectedVertices.length > 3;

  useEffect(() => {
    onValidationChange?.(validation.valid);
  }, [onValidationChange, validation.valid]);

  const commit = (
    next: RestrictedZoneGeometry | null,
    previousGeometry: RestrictedZoneGeometry | null = state.geometry,
  ) => {
    dispatch({ type: 'COMMIT_GEOMETRY', geometry: next, previousGeometry });
    onChange?.(next);
  };
  const undo = () => {
    const previous = state.past.at(-1);
    if (previous === undefined) return;
    dispatch({ type: 'UNDO' });
    onChange?.(previous);
  };
  const redo = () => {
    const next = state.future[0];
    if (next === undefined) return;
    dispatch({ type: 'REDO' });
    onChange?.(next);
  };
  const removeVertex = (polygonIndex: number, vertexIndex: number) => {
    const next = deleteVertex(state.geometry, polygonIndex, vertexIndex);
    if (geometryFingerprint(next) === geometryFingerprint(state.geometry)) return;
    commit(next);
    dispatch({ type: 'SELECT_VERTEX', polygonIndex, vertexIndex: null });
  };
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (isTextInput(event.target)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selectedPolygonIndex !== null &&
        state.selectedVertexIndex !== null
      ) {
        event.preventDefault();
        removeVertex(selectedPolygonIndex, state.selectedVertexIndex);
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });
  const selectMode = (mode: GeometryEditorMode) => {
    if (mode === 'edit' && state.geometry === null) return;
    setImportError(null);
    dispatch({ type: 'SET_MODE', mode });
  };
  const importGeometry = async (file: File) => {
    try {
      const next = parseEditableGeoJson(JSON.parse(await file.text()) as unknown);
      const result = validateRestrictedZoneGeometry(next);
      if (!result.valid) throw new Error(result.issues[0]?.message ?? 'Hình học không hợp lệ.');
      setImportError(null);
      commit(next);
      setImportedFile(file);
      dispatch({ type: 'SELECT_POLYGON', polygonIndex: 0 });
      requestAnimationFrame(() => controller?.fitGeometry());
    } catch (error) {
      setImportError(
        error instanceof SyntaxError
          ? 'Không thể đọc dữ liệu trong tệp. Hãy kiểm tra cấu trúc GeoJSON rồi thử lại.'
          : error instanceof Error
            ? error.message
            : 'Không thể đọc dữ liệu trong tệp GeoJSON.',
      );
    }
  };

  if (readOnly) {
    return (
      <div className="space-y-3">
        <div className="h-[28rem] overflow-hidden rounded-md border">
          <LazyRestrictedZoneMapCanvas geometry={geometry} readOnly />
        </div>
        <p className="text-sm text-muted-foreground">
          {polygons.length} đa giác · {polygons.flat(2).length} vị trí · SRID 4326
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'grid min-h-0 overflow-hidden border-y bg-background lg:grid-cols-[minmax(0,1fr)_clamp(20rem,30vw,26rem)]',
        workspace ? 'h-full' : 'min-h-[44rem] lg:h-[46rem]',
      )}
      data-testid="restricted-zone-geometry-editor"
    >
      <div className="flex min-h-[24rem] min-w-0 flex-col lg:min-h-0">
        <GeometryEditorToolbar
          canComplete={canComplete}
          canDeleteVertex={canDeleteSelectedVertex}
          canEdit={state.geometry !== null}
          canFit={state.geometry !== null}
          canRedo={state.future.length > 0}
          canUndo={state.past.length > 0}
          hasGeometry={state.geometry !== null}
          mode={state.mode}
          onComplete={() => controller?.completePolygon()}
          onDeleteVertex={() => {
            if (selectedPolygonIndex === null || state.selectedVertexIndex === null) return;
            removeVertex(selectedPolygonIndex, state.selectedVertexIndex);
          }}
          onFit={() => controller?.fitGeometry()}
          onModeChange={selectMode}
          onRedo={redo}
          onUndo={undo}
        />
        <p
          aria-live="polite"
          className="shrink-0 border-b bg-muted/60 px-3 py-2 text-sm"
          id="geometry-mode-instruction"
        >
          {modeInstruction(
            state.mode,
            state.geometry !== null,
            selectedPolygonIndex,
            selectedPolygonHasHoles,
          )}
          {state.mode === 'edit' && selectedPolygonIndex !== null ? (
            <strong className="ml-2">Đang chọn vùng {selectedPolygonIndex + 1}.</strong>
          ) : null}
        </p>
        <div className="min-h-[20rem] flex-1">
          <LazyRestrictedZoneMapCanvas
            geometry={state.geometry}
            mode={state.mode}
            onCanCompleteChange={setCanComplete}
            onChange={(next, change) => {
              if (change.commit) {
                commit(next, change.previousGeometry ?? state.geometry);
              } else {
                dispatch({ type: 'REPLACE_GEOMETRY', geometry: next });
                onChange?.(next);
              }
            }}
            onControllerChange={setController}
            onModeResolved={(nextMode) => dispatch({ type: 'SET_MODE', mode: nextMode })}
            onSelectPolygon={(polygonIndex) => dispatch({ type: 'SELECT_POLYGON', polygonIndex })}
            onSelectVertex={(polygonIndex, vertexIndex) =>
              dispatch({ type: 'SELECT_VERTEX', polygonIndex, vertexIndex })
            }
            readOnly={false}
            selectedPolygonIndex={selectedPolygonIndex}
          />
        </div>
      </div>

      <aside className="min-h-0 overflow-y-auto border-t p-4 lg:border-l lg:border-t-0">
        {detailsPanel ? <div className="mb-5">{detailsPanel}</div> : null}
        <div>
          <div>
            <h3 className="font-semibold">Hình học</h3>
            <p className="text-xs text-muted-foreground">GeoJSON [kinh độ, vĩ độ] · SRID 4326</p>
          </div>
        </div>
        <FileDropzone
          accept={restrictedZoneGeoJsonAcceptedFileTypes}
          acceptedFileLabel="GeoJSON"
          className="mt-4"
          error={importError}
          files={importedFile === null ? [] : [importedFile]}
          maxSizeBytes={restrictedZoneGeoJsonMaxBytes}
          onFilesSelected={(files) => {
            const file = files[0];
            if (file !== undefined) void importGeometry(file);
          }}
          onRemoveFile={() => {
            setImportedFile(null);
            setImportError(null);
          }}
          selectedStatusLabel="Dữ liệu GeoJSON đã được nạp vào bản nháp hình học."
        />
        <div aria-live="polite" className="mt-4 border-y py-3 text-sm">
          <p className="font-medium">
            {validation.valid ? 'Hình học hợp lệ' : 'Hình học cần được sửa'}
          </p>
          {validation.issues.slice(0, 4).map((issue, index) => (
            <p className="mt-1 text-destructive" key={`${issue.code}-${index}`} role="alert">
              {issue.message}
            </p>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2" role="list" aria-label="Danh sách vùng">
          {polygons.map((polygon, polygonIndex) => (
            <button
              aria-pressed={selectedPolygonIndex === polygonIndex}
              className={cn(
                buttonClass,
                'min-h-11 px-2 py-1 text-xs',
                selectedPolygonIndex === polygonIndex &&
                  'border-primary bg-accent text-accent-foreground',
              )}
              key={polygonIndex}
              onClick={() => dispatch({ type: 'SELECT_POLYGON', polygonIndex })}
              type="button"
            >
              Vùng {polygonIndex + 1}
              {polygonHasHoles(polygon) ? ` · ${polygon.length - 1} vùng rỗng` : ''}
            </button>
          ))}
        </div>
        {selectedPolygonIndex !== null && selectedPolygon ? (
          <>
            {polygonHasHoles(selectedPolygon) ? (
              <p className="mt-4 text-sm text-muted-foreground">
                Vùng này có phần rỗng. Bạn có thể kéo cả vùng; việc sửa đỉnh và cấu trúc phần rỗng
                cần thực hiện bằng GeoJSON để tránh làm sai dữ liệu import.
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                className={destructiveButtonClass}
                onClick={() => {
                  commit(deletePolygon(state.geometry, selectedPolygonIndex));
                  dispatch({
                    type: 'SELECT_POLYGON',
                    polygonIndex: polygons.length > 1 ? 0 : null,
                  });
                }}
                type="button"
              >
                <Trash2 aria-hidden="true" className="size-4" /> Xóa vùng
              </button>
              <button
                className={buttonClass}
                onClick={() => {
                  commit(null);
                  dispatch({ type: 'SELECT_POLYGON', polygonIndex: null });
                  dispatch({ type: 'SET_MODE', mode: 'pan' });
                }}
                type="button"
              >
                <Trash2 aria-hidden="true" className="size-4" />
                Xóa toàn bộ hình học
              </button>
            </div>
            {selectedCoordinate &&
            state.selectedVertexIndex !== null &&
            !polygonHasHoles(selectedPolygon) ? (
              <GeometryInspector
                coordinate={selectedCoordinate as LngLatCoordinate}
                deleteDisabled={selectedVertices.length <= 3}
                onDelete={() => removeVertex(selectedPolygonIndex, state.selectedVertexIndex!)}
                onUpdate={(coordinate) =>
                  commit(
                    moveVertex(
                      state.geometry,
                      selectedPolygonIndex,
                      state.selectedVertexIndex!,
                      coordinate,
                    ),
                  )
                }
                key={`${selectedPolygonIndex}-${state.selectedVertexIndex}-${selectedCoordinate.join('-')}`}
                vertexIndex={state.selectedVertexIndex}
              />
            ) : null}
            <GeometryCoordinateList
              onDeleteVertex={(vertexIndex) => removeVertex(selectedPolygonIndex, vertexIndex)}
              onFocusVertex={(vertexIndex) =>
                controller?.focusVertex(selectedPolygonIndex, vertexIndex)
              }
              onSelectVertex={(vertexIndex) =>
                dispatch({ type: 'SELECT_VERTEX', polygonIndex: selectedPolygonIndex, vertexIndex })
              }
              polygon={selectedPolygon}
              polygonIndex={selectedPolygonIndex}
            />
          </>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">
            Chọn “Vẽ khu vực” hoặc nhập GeoJSON để bắt đầu.
          </p>
        )}
        <p className="mt-5 text-xs text-muted-foreground">
          Thay đổi hiện tại:{' '}
          {geometryFingerprint(state.geometry) === initialGeometryFingerprint
            ? 'chưa có thay đổi'
            : 'chưa lưu'}
          .
        </p>
      </aside>
    </div>
  );
}
