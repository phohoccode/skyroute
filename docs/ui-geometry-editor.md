# Restricted Zone Geometry Editor

## Scope and architecture

The Restricted Zone editor is a client-only workspace used by the create dialog and draft detail flow. It keeps metadata and geometry in local form state; preview is compute-only, and the create/update API is called only by the explicit `Tạo bản nháp` or `Lưu bản nháp` button.

The implementation is split into the form boundary, geometry reducer/history, GeoJSON helpers, real-time validation, toolbar, coordinate inspector/list, and the lazy MapLibre adapter. MapLibre and Terra Draw are loaded only in the existing client map chunk. API calls are not part of the geometry editor.

## Geometry model

- API input/output is GeoJSON `Polygon` or `MultiPolygon`.
- Coordinates are always `[longitude, latitude]` in SRID 4326.
- One polygon exports as `Polygon`; two or more export as `MultiPolygon`.
- Each ring is explicitly closed. The closing coordinate is not shown as a duplicate editable vertex.
- Imported holes are preserved. Because Terra Draw's polygon mode does not safely edit holes, a polygon with holes is rendered and retained but locked from mouse editing. Batch import and the backend validator remain the supported path for changing hole topology.

## Modes and pointer behavior

- `pan`: map drag/zoom only; map clicks never create vertices.
- `draw`: click/tap creates vertices; the first vertex, double-click, Enter, or `Hoàn tất` closes the polygon after at least three vertices. Escape cancels only the in-progress polygon.
- `edit`: pointer-down inside a fill selects that component before drag handling. Dragging the fill moves the complete Polygon component, including every hole, without moving another MultiPolygon component. Vertices and midpoint handles remain owned by Terra Draw for reshape and insertion.

The toolbar presents one context-sensitive draw action: `Vẽ khu vực` for empty geometry and `Thêm vùng rời` after the first component exists. These actions are never displayed together. `Xóa đỉnh đã chọn` is an action, not a mode, and is enabled only in edit mode when an editable vertex is selected and the ring remains valid after deletion. Delete/Backspace provides the same contextual keyboard action outside text inputs. A polygon cannot be reduced below three vertices.

`Xóa đỉnh đã chọn`, `Xóa vùng`, and `Xóa toàn bộ hình học` are separate operations. Draw completion and mode changes never submit the form.

When fills overlap, the currently selected component has priority. Without a current selection, the latest matching component is selected; the side-panel component list remains the deterministic fallback. A polygon with holes can be translated as a complete component, but its vertices and hole topology remain locked from pointer editing and must be replaced through GeoJSON.

## History and validation

History retains at most 50 committed geometry states. Add, complete, drag-drop, midpoint insertion, coordinate update, delete, import, polygon removal, and clear create one entry. Whole-component drag renders directly in MapLibre/Terra Draw while the pointer moves and commits to React form state exactly once on pointer-up. Pointer cancellation restores the original geometry. Pointer move, hover, pan, and zoom do not create history entries. Keyboard shortcuts are Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y, except while editing text inputs.

Client validation checks non-empty geometry, finite SRID 4326 ranges, explicit closure, three unique vertices, consecutive duplicates, non-zero area, self-intersection, and hole containment/intersection. The backend preview remains authoritative and runs before save. Errors stay visible while the geometry remains editable.

## Accessibility and responsive behavior

Mode buttons expose labels, tooltips, pressed state, and focus indicators. The coordinate panel is the keyboard fallback for precise edits. Status and validation changes use live regions. Desktop uses a large map with a 320-416 px side panel. Tablet stacks the map and panel. Mobile uses the full viewport dialog, horizontally scrollable toolbar, at least 44 px controls, an internally scrolling panel, and a persistent footer.

Terra Draw supports pointer events used by mouse, pen, and touch. Touch users must select pan or edit explicitly to avoid gesture conflicts. The canvas itself is not claimed as fully keyboard accessible; the coordinate panel provides the keyboard path.

## Import and unsaved work

The editor import accepts a raw Polygon/MultiPolygon, a matching Feature, or a FeatureCollection containing exactly one feature. Import only updates local draft state and is undoable. The separate batch-import flow remains available for multi-feature files and still requires preview plus explicit commit.

Closing the editor with dirty metadata or geometry opens a confirmation dialog. Browser reload/navigation uses the native `beforeunload` safeguard. Failed map/style chunks show a local retry state and do not clear form geometry.

## Prohibited patterns

- Do not parse or swap latitude/longitude in UI components.
- Do not flatten MultiPolygon or silently discard holes.
- Do not recreate the map for React geometry updates.
- Do not add history entries for every drag pixel.
- Do not submit on draw completion, mode change, import, or preview.
- Do not add a second draw library or import MapLibre/Terra Draw into a server component.
