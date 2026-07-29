import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import { geometryFingerprint } from '@web/features/admin/components/geometry-editor/geometry-utils';
import type { GeometryEditorMode } from '@web/features/admin/components/geometry-editor/geometry.types';

const historyLimit = 50;

export type GeometryEditorState = Readonly<{
  future: readonly (RestrictedZoneGeometry | null)[];
  geometry: RestrictedZoneGeometry | null;
  mode: GeometryEditorMode;
  past: readonly (RestrictedZoneGeometry | null)[];
  selectedPolygonIndex: number | null;
  selectedVertexIndex: number | null;
}>;

export type GeometryEditorAction =
  | Readonly<{ type: 'SET_MODE'; mode: GeometryEditorMode }>
  | Readonly<{ type: 'SELECT_POLYGON'; polygonIndex: number | null }>
  | Readonly<{ type: 'SELECT_VERTEX'; polygonIndex: number; vertexIndex: number | null }>
  | Readonly<{ type: 'REPLACE_GEOMETRY'; geometry: RestrictedZoneGeometry | null }>
  | Readonly<{
      type: 'COMMIT_GEOMETRY';
      geometry: RestrictedZoneGeometry | null;
      previousGeometry?: RestrictedZoneGeometry | null;
    }>
  | Readonly<{ type: 'UNDO' }>
  | Readonly<{ type: 'REDO' }>;

export function createGeometryEditorState(
  geometry: RestrictedZoneGeometry | null,
): GeometryEditorState {
  return {
    future: [],
    geometry,
    mode: 'pan',
    past: [],
    selectedPolygonIndex: geometry === null ? null : 0,
    selectedVertexIndex: null,
  };
}

export function geometryEditorReducer(
  state: GeometryEditorState,
  action: GeometryEditorAction,
): GeometryEditorState {
  switch (action.type) {
    case 'SET_MODE':
      return {
        ...state,
        mode: action.mode,
        selectedVertexIndex: action.mode === 'pan' ? null : state.selectedVertexIndex,
      };
    case 'SELECT_POLYGON':
      return { ...state, selectedPolygonIndex: action.polygonIndex, selectedVertexIndex: null };
    case 'SELECT_VERTEX':
      return {
        ...state,
        selectedPolygonIndex: action.polygonIndex,
        selectedVertexIndex: action.vertexIndex,
      };
    case 'REPLACE_GEOMETRY':
      return { ...state, geometry: action.geometry };
    case 'COMMIT_GEOMETRY': {
      const previous =
        action.previousGeometry === undefined ? state.geometry : action.previousGeometry;
      if (geometryFingerprint(previous) === geometryFingerprint(action.geometry)) {
        return { ...state, geometry: action.geometry };
      }
      return {
        ...state,
        future: [],
        geometry: action.geometry,
        past: [...state.past, previous].slice(-historyLimit),
      };
    }
    case 'UNDO': {
      const previous = state.past.at(-1);
      if (previous === undefined) return state;
      return {
        ...state,
        future: [state.geometry, ...state.future].slice(0, historyLimit),
        geometry: previous,
        past: state.past.slice(0, -1),
        selectedVertexIndex: null,
      };
    }
    case 'REDO': {
      const next = state.future[0];
      if (next === undefined) return state;
      return {
        ...state,
        future: state.future.slice(1),
        geometry: next,
        past: [...state.past, state.geometry].slice(-historyLimit),
        selectedVertexIndex: null,
      };
    }
  }
}
