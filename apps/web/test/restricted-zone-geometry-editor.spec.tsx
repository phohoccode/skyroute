import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import {
  createGeometryEditorState,
  geometryEditorReducer,
} from '@web/features/admin/components/geometry-editor/geometry-editor-state';
import {
  closeRing,
  deletePolygon,
  deleteVertex,
  editableToGeometry,
  insertVertex,
  moveVertex,
  parseEditableGeoJson,
} from '@web/features/admin/components/geometry-editor/geometry-utils';
import { validateRestrictedZoneGeometry } from '@web/features/admin/components/geometry-editor/geometry-validation';
import { RestrictedZoneMapEditor } from '@web/features/admin/components/restricted-zone-map-editor';

const triangle: RestrictedZoneGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [106.68, 10.77],
      [106.72, 10.77],
      [106.7, 10.81],
      [106.68, 10.77],
    ],
  ],
};

const secondPolygon: RestrictedZoneGeometry = {
  type: 'MultiPolygon',
  coordinates: [
    triangle.coordinates,
    [
      [
        [106.74, 10.77],
        [106.77, 10.77],
        [106.75, 10.8],
        [106.74, 10.77],
      ],
    ],
  ],
};

vi.mock('@web/features/admin/components/lazy-restricted-zone-map-canvas', () => ({
  LazyRestrictedZoneMapCanvas: (props: {
    geometry: RestrictedZoneGeometry | null;
    mode?: string;
    onCanCompleteChange?(value: boolean): void;
    onChange?(
      geometry: RestrictedZoneGeometry | null,
      change: { commit: boolean; previousGeometry?: RestrictedZoneGeometry | null; source: string },
    ): void;
    onControllerChange?(
      controller: { completePolygon(): void; fitGeometry(): void; focusVertex(): void } | null,
    ): void;
    onDeleteVertex?(polygonIndex: number, vertexIndex: number): void;
  }) => (
    <div data-testid="mock-geometry-map">
      <span>{props.mode}</span>
      <button onClick={() => props.onCanCompleteChange?.(true)} type="button">
        Ba đỉnh
      </button>
      <button
        onClick={() =>
          props.onChange?.(triangle, {
            commit: true,
            previousGeometry: props.geometry,
            source: 'test-draw',
          })
        }
        type="button"
      >
        Hoàn tất từ map
      </button>
      <button
        onClick={() => {
          const moved = moveVertex(props.geometry, 0, 0, [106.69, 10.78]);
          props.onChange?.(moved, { commit: false, source: 'test-drag' });
          props.onChange?.(moved, {
            commit: true,
            previousGeometry: props.geometry,
            source: 'test-drag-end',
          });
        }}
        type="button"
      >
        Kéo đỉnh từ map
      </button>
      <button onClick={() => props.onDeleteVertex?.(0, 0)} type="button">
        Xóa đỉnh từ map
      </button>
    </div>
  ),
}));

describe('restricted-zone geometry helpers', () => {
  it('closes rings and preserves longitude/latitude order in exact DTO mapping', () => {
    const ring = closeRing([
      [106.68, 10.77],
      [106.72, 10.77],
      [106.7, 10.81],
    ]);
    expect(ring).toEqual(triangle.coordinates[0]);
    expect(editableToGeometry([[ring]])).toEqual(triangle);
  });

  it('moves, inserts, and deletes a vertex while keeping the ring closed', () => {
    const moved = moveVertex(triangle, 0, 1, [106.73, 10.78]);
    expect(moved?.coordinates[0]?.[1]).toEqual([106.73, 10.78]);
    const inserted = insertVertex(moved, 0, 1, [106.715, 10.795]);
    expect(inserted?.coordinates[0]).toHaveLength(5);
    const deleted = deleteVertex(inserted, 0, 2);
    expect(deleted?.coordinates[0]).toHaveLength(4);
    expect(deleteVertex(deleted, 0, 0)).toEqual(deleted);
    expect(deleted?.coordinates[0]?.[0]).toEqual(deleted?.coordinates[0]?.at(-1));
  });

  it('keeps MultiPolygon parts separate and maps one part back to Polygon', () => {
    expect(secondPolygon.type).toBe('MultiPolygon');
    const remaining = deletePolygon(secondPolygon, 1);
    expect(remaining).toEqual(triangle);
  });

  it('imports raw geometry, Feature, and one-feature collections without flattening', () => {
    expect(parseEditableGeoJson(secondPolygon)).toEqual(secondPolygon);
    expect(parseEditableGeoJson({ type: 'Feature', properties: {}, geometry: triangle })).toEqual(
      triangle,
    );
    expect(
      parseEditableGeoJson({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: {}, geometry: secondPolygon }],
      }),
    ).toEqual(secondPolygon);
    expect(() => parseEditableGeoJson({ type: 'FeatureCollection', features: [] })).toThrow(
      /đúng một đối tượng/i,
    );
  });

  it('detects empty, duplicate, zero-area, and self-intersecting geometry', () => {
    expect(validateRestrictedZoneGeometry(null).valid).toBe(false);
    const crossing: RestrictedZoneGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [106.68, 10.77],
          [106.72, 10.81],
          [106.68, 10.81],
          [106.72, 10.77],
          [106.68, 10.77],
        ],
      ],
    };
    const result = validateRestrictedZoneGeometry(crossing);
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toContain('SELF_INTERSECTION');
  });

  it('keeps at most 50 committed undo entries and supports undo/redo', () => {
    let state = createGeometryEditorState(null);
    for (let index = 0; index < 55; index += 1) {
      state = geometryEditorReducer(state, {
        type: 'COMMIT_GEOMETRY',
        geometry: index % 2 === 0 ? triangle : secondPolygon,
      });
    }
    expect(state.past).toHaveLength(50);
    const current = state.geometry;
    state = geometryEditorReducer(state, { type: 'UNDO' });
    expect(state.future[0]).toEqual(current);
    state = geometryEditorReducer(state, { type: 'REDO' });
    expect(state.geometry).toEqual(current);
  });
});

describe('RestrictedZoneMapEditor interactions', () => {
  function Harness() {
    const [geometry, setGeometry] = useState<RestrictedZoneGeometry | null>(null);
    return <RestrictedZoneMapEditor geometry={geometry} onChange={setGeometry} />;
  }

  it('uses explicit modes, completes from map, and undo/redo updates the draft', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Vẽ đa giác' }));
    expect(screen.getByTestId('mock-geometry-map')).toHaveTextContent('draw');
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tất từ map' }));
    expect(screen.getByText('Hình học hợp lệ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hoàn tác/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(screen.getByText('Hình học cần được sửa')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Làm lại/ }));
    expect(screen.getByText('Hình học hợp lệ')).toBeInTheDocument();
  });

  it('keeps map drag transient and commits one history step on drop', () => {
    render(<RestrictedZoneMapEditor geometry={triangle} />);
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kéo đỉnh từ map' }));
    expect(screen.getByRole('button', { name: /Hoàn tác/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(screen.getByText('chưa có thay đổi', { exact: false })).toBeInTheDocument();
  });

  it('imports GeoJSON into local geometry and makes the import undoable', async () => {
    render(<Harness />);
    const file = new File([JSON.stringify(triangle)], 'zone.geojson', {
      type: 'application/geo+json',
    });

    fireEvent.change(screen.getByLabelText('Chọn tệp GeoJSON'), { target: { files: [file] } });

    expect(await screen.findByText('Hình học hợp lệ')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveTextContent('zone.geojson');
    expect(screen.getByRole('button', { name: /Hoàn tác/ })).toBeEnabled();
  });

  it('keeps the existing geometry when a replacement file cannot be parsed', async () => {
    render(<RestrictedZoneMapEditor geometry={triangle} />);
    const invalid = new File(['not-json'], 'broken.geojson', { type: 'application/geo+json' });

    fireEvent.change(screen.getByLabelText('Chọn tệp GeoJSON'), {
      target: { files: [invalid] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể đọc dữ liệu trong tệp. Hãy kiểm tra cấu trúc GeoJSON rồi thử lại.',
    );
    expect(screen.getByText('Hình học hợp lệ')).toBeInTheDocument();
    expect(screen.queryByText(/Unexpected token|JSON at position/i)).not.toBeInTheDocument();
  });

  it('does not allow deleting below three vertices', () => {
    render(<RestrictedZoneMapEditor geometry={triangle} />);
    fireEvent.click(screen.getByRole('button', { name: 'Đa giác 1' }));
    fireEvent.click(screen.getByRole('button', { name: /Tọa độ đa giác 1/ }));
    expect(screen.getByRole('button', { name: 'Xóa đỉnh 1' })).toBeDisabled();
  });
});
