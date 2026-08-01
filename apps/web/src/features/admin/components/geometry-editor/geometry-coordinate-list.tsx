'use client';

import { Crosshair, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { buttonClass } from '@web/features/admin/components/admin-ui';
import { openRing } from '@web/features/admin/components/geometry-editor/geometry-utils';
import type { EditablePolygon } from '@web/features/admin/components/geometry-editor/geometry.types';

const visibleVertexLimit = 100;

export function GeometryCoordinateList({
  onFocusVertex,
  onSelectVertex,
  onDeleteVertex,
  polygon,
  polygonIndex,
}: Readonly<{
  onDeleteVertex(vertexIndex: number): void;
  onFocusVertex(vertexIndex: number): void;
  onSelectVertex(vertexIndex: number): void;
  polygon: EditablePolygon;
  polygonIndex: number;
}>) {
  const [expanded, setExpanded] = useState(false);
  const vertices = openRing(polygon[0] ?? []);
  const visibleVertices = vertices.slice(0, visibleVertexLimit);
  return (
    <section className="border-t pt-4">
      <button
        aria-expanded={expanded}
        className="flex min-h-11 w-full items-center justify-between text-left text-sm font-medium"
        onClick={() => setExpanded((value) => !value)}
        type="button"
      >
        Tọa độ đa giác {polygonIndex + 1}
        <span className="text-muted-foreground">{vertices.length} đỉnh</span>
      </button>
      {expanded ? (
        <div className="mt-2 max-h-72 overflow-y-auto border-y">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-background">
              <tr>
                <th className="p-2">#</th>
                <th className="p-2">Kinh độ</th>
                <th className="p-2">Vĩ độ</th>
                <th className="p-2">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleVertices.map((coordinate, vertexIndex) => (
                <tr className="border-t" key={`${vertexIndex}-${coordinate.join('-')}`}>
                  <td className="p-2">{vertexIndex + 1}</td>
                  <td className="p-2 font-mono">{coordinate[0]}</td>
                  <td className="p-2 font-mono">{coordinate[1]}</td>
                  <td className="p-1">
                    <div className="flex justify-end gap-1">
                      <button
                        aria-label={`Căn bản đồ vào đỉnh ${vertexIndex + 1}`}
                        className={`${buttonClass} min-h-11 min-w-11 p-2`}
                        onClick={() => {
                          onSelectVertex(vertexIndex);
                          onFocusVertex(vertexIndex);
                        }}
                        type="button"
                      >
                        <Crosshair aria-hidden="true" className="size-4" />
                      </button>
                      <button
                        aria-label={`Xóa đỉnh ${vertexIndex + 1}`}
                        className={`${buttonClass} min-h-11 min-w-11 p-2`}
                        disabled={vertices.length <= 3 || polygon.length > 1}
                        onClick={() => onDeleteVertex(vertexIndex)}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {vertices.length > visibleVertexLimit ? (
            <p className="border-t p-3 text-xs text-muted-foreground">
              Chỉ hiển thị {visibleVertexLimit} đỉnh đầu tiên để giữ thao tác mượt. Chọn đỉnh trực
              tiếp trên bản đồ để chỉnh sửa phần còn lại.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
