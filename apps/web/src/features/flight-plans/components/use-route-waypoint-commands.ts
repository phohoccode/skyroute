import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import type {
  UseFieldArrayAppend,
  UseFieldArrayMove,
  UseFieldArrayPrepend,
  UseFieldArrayRemove,
  UseFormSetValue,
} from 'react-hook-form';

import type { UserLocationRequestSource, UserLocationResolution } from './route-map.types';
import type { FlightPlanFormValues } from '../validation/flight-plan-schemas';

export type RoutePointValues = FlightPlanFormValues['waypoints'][number];
export type RouteInteractionMode = 'ADD_WAYPOINT' | 'SET_HOME' | null;
export type HomeReplacement = Readonly<{
  latitude: number;
  longitude: number;
  source: 'CURRENT_LOCATION' | 'MAP';
}>;

type MoveDirection = 'DOWN' | 'UP';

export function getSelectionAfterWaypointRemoval(
  points: readonly RoutePointValues[],
  index: number,
): string | null {
  return points[index + 1]?.clientId ?? points[index - 1]?.clientId ?? null;
}

export function getWaypointMoveTarget(
  points: readonly RoutePointValues[],
  index: number,
  direction: MoveDirection,
): Readonly<{ clientId: string; nextIndex: number }> | null {
  const point = points[index];
  if (point === undefined || point.type === 'HOME') return null;
  const nextIndex = direction === 'UP' ? index - 1 : index + 1;
  if (nextIndex < 1 || nextIndex >= points.length) return null;
  return { clientId: point.clientId, nextIndex };
}

type UseRouteWaypointCommandsOptions = Readonly<{
  append: UseFieldArrayAppend<FlightPlanFormValues, 'waypoints'>;
  createPoint(type: 'HOME' | 'WAYPOINT', longitude: number, latitude: number): RoutePointValues;
  interactionMode: RouteInteractionMode;
  move: UseFieldArrayMove;
  onAnnouncement(message: string): void;
  onHomeReplacement(replacement: HomeReplacement | null): void;
  onInteractionModeChange(mode: RouteInteractionMode): void;
  onSelectedClientIdChange(clientId: string | null): void;
  onWaypointPanelOpenChange(open: boolean): void;
  points: readonly RoutePointValues[];
  prepend: UseFieldArrayPrepend<FlightPlanFormValues, 'waypoints'>;
  remove: UseFieldArrayRemove;
  selectedClientId: string | null;
  setValue: UseFormSetValue<FlightPlanFormValues>;
}>;

type RouteWaypointCommands = Readonly<{
  addWaypoint(longitude: number, latitude: number): void;
  confirmHomeReplacement(replacement: HomeReplacement): void;
  createHome(longitude: number, latitude: number): void;
  focusActionRef: MutableRefObject<string | null>;
  handleMapClick(longitude: number, latitude: number): void;
  handleUserLocationResolved(
    longitude: number,
    latitude: number,
    source: UserLocationRequestSource,
  ): UserLocationResolution;
  removeWaypoint(index: number): void;
  reorderWaypoint(index: number, direction: MoveDirection): void;
  selectPoint(clientId: string): void;
  updateCoordinates(clientId: string, longitude: number, latitude: number): void;
}>;

function pointLabel(point: RoutePointValues, index: number): string {
  return point.type === 'HOME' ? 'Điểm xuất phát' : `Điểm hành trình ${index}`;
}

export function useRouteWaypointCommands({
  append,
  createPoint,
  interactionMode,
  move,
  onAnnouncement,
  onHomeReplacement,
  onInteractionModeChange,
  onSelectedClientIdChange,
  onWaypointPanelOpenChange,
  points,
  prepend,
  remove,
  selectedClientId,
  setValue,
}: UseRouteWaypointCommandsOptions): RouteWaypointCommands {
  const pointsRef = useRef(points);
  const pendingSelectionRef = useRef<string | null>(null);
  const focusActionRef = useRef<string | null>(null);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    if (selectedClientId === null) return;
    if (points.some((point) => point.clientId === selectedClientId)) {
      if (pendingSelectionRef.current === selectedClientId) pendingSelectionRef.current = null;
      return;
    }
    if (pendingSelectionRef.current === selectedClientId) return;
    onSelectedClientIdChange(null);
  }, [onSelectedClientIdChange, points, selectedClientId]);

  const openWaypointPanel = useCallback((): void => {
    onWaypointPanelOpenChange(true);
  }, [onWaypointPanelOpenChange]);

  const selectPoint = (clientId: string): void => {
    onSelectedClientIdChange(clientId);
    openWaypointPanel();
    onInteractionModeChange(null);
  };

  const updateCoordinates = (clientId: string, longitude: number, latitude: number): void => {
    const index = pointsRef.current.findIndex((point) => point.clientId === clientId);
    if (index < 0) return;
    setValue(`waypoints.${index}.longitude`, longitude, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue(`waypoints.${index}.latitude`, latitude, {
      shouldDirty: true,
      shouldValidate: true,
    });
    onSelectedClientIdChange(clientId);
    openWaypointPanel();
  };

  const createHome = useCallback(
    (longitude: number, latitude: number): void => {
      const createdHome = createPoint('HOME', longitude, latitude);
      pointsRef.current = [createdHome, ...pointsRef.current];
      pendingSelectionRef.current = createdHome.clientId;
      prepend(createdHome, { shouldFocus: false });
      onSelectedClientIdChange(createdHome.clientId);
      openWaypointPanel();
      onInteractionModeChange(null);
      onAnnouncement('Đã đặt điểm xuất phát.');
    },
    [
      createPoint,
      onAnnouncement,
      onInteractionModeChange,
      onSelectedClientIdChange,
      openWaypointPanel,
      prepend,
    ],
  );

  const addWaypoint = (longitude: number, latitude: number): void => {
    const point = createPoint('WAYPOINT', longitude, latitude);
    const waypointIndex = pointsRef.current.length;
    pointsRef.current = [...pointsRef.current, point];
    pendingSelectionRef.current = point.clientId;
    append(point, { shouldFocus: false });
    onSelectedClientIdChange(point.clientId);
    openWaypointPanel();
    onInteractionModeChange(null);
    onAnnouncement(`Đã thêm điểm hành trình ${waypointIndex}.`);
  };

  const handleUserLocationResolved = useCallback(
    (
      longitude: number,
      latitude: number,
      source: UserLocationRequestSource,
    ): UserLocationResolution => {
      const currentHome = pointsRef.current.find((point) => point.type === 'HOME');
      if (currentHome === undefined) {
        createHome(longitude, latitude);
        onAnnouncement('Đã dùng vị trí hiện tại làm điểm xuất phát.');
        return 'HOME_CREATED';
      }
      if (source === 'AUTO') return 'HOME_PRESERVED';
      onHomeReplacement({ latitude, longitude, source: 'CURRENT_LOCATION' });
      return 'HOME_REPLACEMENT_PENDING';
    },
    [createHome, onAnnouncement, onHomeReplacement],
  );

  const confirmHomeReplacement = (replacement: HomeReplacement): void => {
    const currentHome = pointsRef.current.find((point) => point.type === 'HOME');
    if (currentHome === undefined) {
      createHome(replacement.longitude, replacement.latitude);
    } else {
      updateCoordinates(currentHome.clientId, replacement.longitude, replacement.latitude);
      onAnnouncement('Đã thay điểm xuất phát.');
    }
    onInteractionModeChange(null);
    onHomeReplacement(null);
  };

  const removeWaypoint = (index: number): void => {
    const removed = pointsRef.current[index];
    if (removed === undefined) return;
    const nextSelection = getSelectionAfterWaypointRemoval(pointsRef.current, index);
    remove(index);
    onSelectedClientIdChange(nextSelection);
    onAnnouncement(`Đã xóa ${pointLabel(removed, index)}.`);
  };

  const reorderWaypoint = (index: number, direction: MoveDirection): void => {
    const target = getWaypointMoveTarget(pointsRef.current, index, direction);
    if (target === null) return;
    move(index, target.nextIndex);
    onSelectedClientIdChange(target.clientId);
    focusActionRef.current = `${target.clientId}:${direction === 'UP' ? 'DOWN' : 'UP'}`;
    onAnnouncement(
      `Đã di chuyển điểm hành trình ${index} ${direction === 'UP' ? 'lên' : 'xuống'}.`,
    );
  };

  const handleMapClick = (longitude: number, latitude: number): void => {
    if (interactionMode === 'SET_HOME') {
      const home = pointsRef.current.find((point) => point.type === 'HOME');
      if (home === undefined) createHome(longitude, latitude);
      else onHomeReplacement({ latitude, longitude, source: 'MAP' });
      onInteractionModeChange(null);
      return;
    }
    if (interactionMode === 'ADD_WAYPOINT') addWaypoint(longitude, latitude);
  };

  return {
    addWaypoint,
    confirmHomeReplacement,
    createHome,
    focusActionRef,
    handleMapClick,
    handleUserLocationResolved,
    removeWaypoint,
    reorderWaypoint,
    selectPoint,
    updateCoordinates,
  };
}
