'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { buttonClass, inputClass } from '@web/features/admin/components/admin-ui';
import type { LngLatCoordinate } from '@web/features/admin/components/geometry-editor/geometry.types';
import { FormField } from '@web/components/shared/form-validation';

export function GeometryInspector({
  coordinate,
  deleteDisabled,
  onDelete,
  onUpdate,
  vertexIndex,
}: Readonly<{
  coordinate: LngLatCoordinate;
  deleteDisabled: boolean;
  onDelete(): void;
  onUpdate(coordinate: LngLatCoordinate): void;
  vertexIndex: number;
}>) {
  const [longitude, setLongitude] = useState(String(coordinate[0]));
  const [latitude, setLatitude] = useState(String(coordinate[1]));
  const commit = () => {
    if (longitude.trim() === '' || latitude.trim() === '') return;
    const nextLongitude = Number(longitude);
    const nextLatitude = Number(latitude);
    if (
      !Number.isFinite(nextLongitude) ||
      !Number.isFinite(nextLatitude) ||
      nextLongitude < -180 ||
      nextLongitude > 180 ||
      nextLatitude < -90 ||
      nextLatitude > 90
    ) {
      return;
    }
    onUpdate([nextLongitude, nextLatitude]);
  };

  const longitudeValid =
    longitude.trim() !== '' &&
    Number.isFinite(Number(longitude)) &&
    Number(longitude) >= -180 &&
    Number(longitude) <= 180;
  const latitudeValid =
    latitude.trim() !== '' &&
    Number.isFinite(Number(latitude)) &&
    Number(latitude) >= -90 &&
    Number(latitude) <= 90;

  return (
    <section aria-label={`Đỉnh ${vertexIndex + 1}`} className="space-y-3 border-y py-4">
      <h4 className="font-medium">Đỉnh #{vertexIndex + 1}</h4>
      <div className="grid grid-cols-2 gap-3">
        <FormField
          id={`geometry-longitude-${vertexIndex}`}
          label="Kinh độ"
          error={longitudeValid ? undefined : 'Kinh độ phải từ -180 đến 180.'}
        >
          <input
            className={`${inputClass} mt-1`}
            max="180"
            min="-180"
            onBlur={commit}
            onChange={(event) => setLongitude(event.target.value)}
            step="any"
            type="number"
            value={longitude}
          />
        </FormField>
        <FormField
          id={`geometry-latitude-${vertexIndex}`}
          label="Vĩ độ"
          error={latitudeValid ? undefined : 'Vĩ độ phải từ -90 đến 90.'}
        >
          <input
            className={`${inputClass} mt-1`}
            max="90"
            min="-90"
            onBlur={commit}
            onChange={(event) => setLatitude(event.target.value)}
            step="any"
            type="number"
            value={latitude}
          />
        </FormField>
      </div>
      <button className={buttonClass} disabled={deleteDisabled} onClick={onDelete} type="button">
        <Trash2 aria-hidden="true" className="size-4" /> Xóa đỉnh
      </button>
    </section>
  );
}
