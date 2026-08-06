import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  archiveBattery,
  archiveDrone,
  createBattery,
  createDrone,
  droneQueryKeys,
  updateBattery,
  updateDrone,
} from '../api/drone-api';
import type { BatteryPayload, DronePayload } from '../types';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';
import type { RequestWithSession } from '@web/features/auth/api/api-client';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';

export type ArchiveTarget =
  | Readonly<{ id: string; kind: 'drone'; name: string }>
  | Readonly<{ id: string; kind: 'battery'; name: string }>;

type DroneManagementMutationCallbacks = Readonly<{
  onBatterySaved(): void;
  onDroneArchived(droneId: string): void;
  onDroneSaved(droneId: string): void;
  onInventoryArchived(): void;
}>;

export function useDroneManagementMutations(
  request: RequestWithSession,
  callbacks: DroneManagementMutationCallbacks,
) {
  const queryClient = useQueryClient();

  const saveDrone = useMutation({
    mutationFn: async ({
      droneId,
      payload,
    }: Readonly<{ droneId: string | null; payload: DronePayload }>) =>
      droneId === null ? createDrone(request, payload) : updateDrone(request, droneId, payload),
    onSuccess: async (drone) => {
      await queryClient.invalidateQueries({ queryKey: droneQueryKeys.drones, exact: true });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      callbacks.onDroneSaved(drone.id);
    },
  });

  const saveBattery = useMutation({
    mutationFn: async ({
      batteryId,
      droneId,
      payload,
    }: Readonly<{ batteryId: string | null; droneId: string; payload: BatteryPayload }>) =>
      batteryId === null
        ? createBattery(request, droneId, payload)
        : updateBattery(request, batteryId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: droneQueryKeys.batteries, exact: true });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      callbacks.onBatterySaved();
    },
  });

  const archiveInventory = useMutation({
    mutationFn: async (target: ArchiveTarget) =>
      target.kind === 'drone'
        ? archiveDrone(request, target.id)
        : archiveBattery(request, target.id),
    onSuccess: async (_result, target) => {
      await queryClient.invalidateQueries({
        queryKey: target.kind === 'drone' ? droneQueryKeys.drones : droneQueryKeys.batteries,
        exact: true,
      });
      if (target.kind === 'drone') {
        await queryClient.invalidateQueries({ queryKey: droneQueryKeys.batteries, exact: true });
        callbacks.onDroneArchived(target.id);
      }
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      callbacks.onInventoryArchived();
      focusMainHeadingAfterDialogClose();
    },
  });

  return { archiveInventory, saveBattery, saveDrone };
}
