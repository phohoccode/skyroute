import { useMemo, useState } from 'react';

import type { Battery, UserDrone } from '../types';

export function resolveSelectedDroneId(
  drones: readonly Pick<UserDrone, 'id'>[],
  selectedDroneId: string | null,
): string | null {
  if (selectedDroneId !== null && drones.some((drone) => drone.id === selectedDroneId)) {
    return selectedDroneId;
  }

  return drones[0]?.id ?? null;
}

export function useDroneManagementSelection(
  drones: readonly UserDrone[],
  batteries: readonly Battery[],
) {
  const [requestedDroneId, setRequestedDroneId] = useState<string | null>(null);
  const selectedDroneId = resolveSelectedDroneId(drones, requestedDroneId);

  const selectedDrone = drones.find((drone) => drone.id === selectedDroneId) ?? null;
  const selectedBatteries = useMemo(
    () => batteries.filter((battery) => battery.userDroneId === selectedDroneId),
    [batteries, selectedDroneId],
  );

  const clearArchivedDrone = (droneId: string) => {
    setRequestedDroneId((current) => (current === droneId ? null : current));
  };

  return {
    clearArchivedDrone,
    selectDrone: setRequestedDroneId,
    selectedBatteries,
    selectedDrone,
    selectedDroneId,
  };
}
