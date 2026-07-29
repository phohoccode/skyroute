import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';

export type LngLatCoordinate = readonly [longitude: number, latitude: number];
export type EditableRing = readonly LngLatCoordinate[];
export type EditablePolygon = readonly EditableRing[];
export type EditableGeometry = readonly EditablePolygon[];

export type GeometryEditorMode = 'pan' | 'draw' | 'edit' | 'delete-vertex';

export type GeometrySelection = Readonly<{
  polygonIndex: number | null;
  vertexIndex: number | null;
}>;

export type GeometryValidationIssue = Readonly<{
  code:
    | 'EMPTY_GEOMETRY'
    | 'INVALID_COORDINATE'
    | 'INVALID_RING'
    | 'SELF_INTERSECTION'
    | 'ZERO_AREA'
    | 'INVALID_HOLE';
  message: string;
  polygonIndex?: number;
  ringIndex?: number;
  segmentIndexes?: readonly [number, number];
  vertexIndex?: number;
}>;

export type GeometryValidationResult = Readonly<{
  issues: readonly GeometryValidationIssue[];
  valid: boolean;
}>;

export type GeometryEditorChange = Readonly<{
  commit: boolean;
  previousGeometry?: RestrictedZoneGeometry | null;
  source: string;
}>;
