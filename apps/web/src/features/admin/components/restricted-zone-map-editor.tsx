'use client';

import { RotateCcw, Trash2 } from 'lucide-react';

import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import { buttonClass, inputClass } from '@web/features/admin/components/admin-ui';
import { LazyRestrictedZoneMapCanvas } from '@web/features/admin/components/lazy-restricted-zone-map-canvas';

type Position = readonly [number, number];

function outerRing(geometry: RestrictedZoneGeometry | null): readonly Position[] {
  if (geometry === null) return [];
  if (geometry.type === 'Polygon') return (geometry.coordinates[0] ?? []) as readonly Position[];
  return (
    ((geometry.coordinates[0] as readonly unknown[] | undefined)?.[0] as
      readonly Position[] | undefined) ?? []
  );
}

function fromRing(ring: readonly Position[]): RestrictedZoneGeometry | null {
  if (ring.length < 3) return null;
  const open =
    ring.length > 1 && ring[0]?.[0] === ring.at(-1)?.[0] && ring[0]?.[1] === ring.at(-1)?.[1]
      ? ring.slice(0, -1)
      : ring;
  if (open.length < 3) return null;
  return { type: 'Polygon', coordinates: [[...open, open[0]!]] };
}

export type RestrictedZoneMapEditorProps = Readonly<{
  geometry: RestrictedZoneGeometry | null;
  onChange?(geometry: RestrictedZoneGeometry | null): void;
  readOnly?: boolean;
}>;

export function RestrictedZoneMapEditor({
  geometry,
  onChange,
  readOnly = false,
}: RestrictedZoneMapEditorProps) {
  const ring = outerRing(geometry);
  const vertices = ring.length > 1 ? ring.slice(0, -1) : ring;
  const updateVertex = (index: number, coordinate: 0 | 1, value: number) => {
    if (!Number.isFinite(value) || !onChange) return;
    const next = vertices.map((point, current) =>
      current === index
        ? ([coordinate === 0 ? value : point[0], coordinate === 1 ? value : point[1]] as Position)
        : point,
    );
    onChange(fromRing(next));
  };

  return (
    <div className="space-y-3">
      <LazyRestrictedZoneMapCanvas geometry={geometry} onChange={onChange} readOnly={readOnly} />
      <div className="flex flex-wrap items-center gap-2">
        {!readOnly ? (
          <button
            className={buttonClass}
            disabled={vertices.length === 0}
            onClick={() => onChange?.(null)}
            type="button"
          >
            <Trash2 aria-hidden="true" className="size-4" /> Clear polygon
          </button>
        ) : null}
        <span className="text-sm text-muted-foreground">{vertices.length} vertices</span>
      </div>
      {!readOnly ? (
        <div>
          <p className="text-sm text-muted-foreground">
            Click the map to add vertices. Coordinates are always longitude, latitude. Edit values
            below for keyboard access.
          </p>
          {vertices.length === 0 ? (
            <button
              className={`${buttonClass} mt-3`}
              onClick={() =>
                onChange?.(
                  fromRing([
                    [106.68, 10.77],
                    [106.72, 10.77],
                    [106.7, 10.81],
                  ]),
                )
              }
              type="button"
            >
              <RotateCcw aria-hidden="true" className="size-4" /> Add editable sample triangle
            </button>
          ) : (
            <div className="mt-3 grid gap-2">
              {vertices.map((position, index) => (
                <div
                  className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[3rem_1fr_1fr_auto]"
                  key={`${index}-${position.join('-')}`}
                >
                  <span className="pb-2 text-xs font-medium">#{index + 1}</span>
                  <label className="text-xs font-medium" htmlFor={`zone-longitude-${index}`}>
                    Longitude
                    <input
                      className={`${inputClass} mt-1`}
                      id={`zone-longitude-${index}`}
                      max="180"
                      min="-180"
                      onChange={(event) => updateVertex(index, 0, Number(event.target.value))}
                      step="any"
                      type="number"
                      value={position[0]}
                    />
                  </label>
                  <label className="text-xs font-medium" htmlFor={`zone-latitude-${index}`}>
                    Latitude
                    <input
                      className={`${inputClass} mt-1`}
                      id={`zone-latitude-${index}`}
                      max="90"
                      min="-90"
                      onChange={(event) => updateVertex(index, 1, Number(event.target.value))}
                      step="any"
                      type="number"
                      value={position[1]}
                    />
                  </label>
                  <button
                    aria-label={`Delete vertex ${index + 1}`}
                    className={buttonClass}
                    onClick={() =>
                      onChange?.(fromRing(vertices.filter((_, current) => current !== index)))
                    }
                    type="button"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
