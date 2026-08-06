'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';

import { ArchiveInventoryDialog } from './archive-inventory-dialog';
import { BatteryFormDialog } from './battery-form-dialog';
import { DroneFormDialog } from './drone-form-dialog';
import { DroneDetailPanel, DroneListPanel } from './drone-inventory-panels';
import type { Battery, BatteryPayload, DronePayload, UserDrone } from '../types';
import {
  type ArchiveTarget,
  useDroneManagementMutations,
} from '../hooks/use-drone-management-mutations';
import { useDroneManagementQueries } from '../hooks/use-drone-management-queries';
import { useDroneManagementSelection } from '../hooks/use-drone-management-selection';
import { useDialogTriggerFocus } from '../hooks/use-dialog-trigger-focus';
import { buttonStyles } from '@web/components/ui/button';
import { useAuth } from '@web/features/auth/hooks/use-auth';

type DroneDialogState =
  | Readonly<{ type: 'closed' }>
  | Readonly<{ type: 'create' }>
  | Readonly<{ droneId: string; type: 'edit' }>;

type BatteryDialogState =
  | Readonly<{ type: 'closed' }>
  | Readonly<{ type: 'create' }>
  | Readonly<{ batteryId: string; type: 'edit' }>;

const closedDroneDialog: DroneDialogState = { type: 'closed' };
const closedBatteryDialog: BatteryDialogState = { type: 'closed' };
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

function findDrone(drones: readonly UserDrone[], state: DroneDialogState): UserDrone | null {
  return state.type === 'edit'
    ? (drones.find((drone) => drone.id === state.droneId) ?? null)
    : null;
}

function findBattery(batteries: readonly Battery[], state: BatteryDialogState): Battery | null {
  return state.type === 'edit'
    ? (batteries.find((battery) => battery.id === state.batteryId) ?? null)
    : null;
}

export function DroneManagementPage() {
  const { request, state } = useAuth();
  const [droneDialog, setDroneDialog] = useState<DroneDialogState>(closedDroneDialog);
  const [batteryDialog, setBatteryDialog] = useState<BatteryDialogState>(closedBatteryDialog);
  const [archiveTarget, setArchiveTarget] = useState<ArchiveTarget | null>(null);
  const droneDialogFocus = useDialogTriggerFocus();
  const batteryDialogFocus = useDialogTriggerFocus();

  const closeDroneDialog = () => {
    setDroneDialog(closedDroneDialog);
    droneDialogFocus.restoreTrigger();
  };
  const closeBatteryDialog = () => {
    setBatteryDialog(closedBatteryDialog);
    batteryDialogFocus.restoreTrigger();
  };
  const openDroneDialog = (nextDialog: Exclude<DroneDialogState, { type: 'closed' }>) => {
    droneDialogFocus.captureTrigger();
    setDroneDialog(nextDialog);
  };
  const openBatteryDialog = (nextDialog: Exclude<BatteryDialogState, { type: 'closed' }>) => {
    batteryDialogFocus.captureTrigger();
    setBatteryDialog(nextDialog);
  };

  const enabled = state.status === 'authenticated';
  const { batteries, batteriesQuery, drones, dronesQuery, modelsQuery } = useDroneManagementQueries(
    request,
    enabled,
  );
  const selection = useDroneManagementSelection(drones, batteries);
  const mutations = useDroneManagementMutations(request, {
    onBatterySaved: closeBatteryDialog,
    onDroneArchived: (droneId) => {
      selection.clearArchivedDrone(droneId);
      setBatteryDialog(closedBatteryDialog);
    },
    onDroneSaved: (droneId) => {
      selection.selectDrone(droneId);
      closeDroneDialog();
    },
    onInventoryArchived: () => setArchiveTarget(null),
  });

  if (!enabled) {
    return <p className="text-sm text-muted-foreground">Đang kiểm tra phiên...</p>;
  }

  const editedDrone = findDrone(drones, droneDialog);
  const editedBattery = findBattery(batteries, batteryDialog);
  const closeArchiveDialog = () => {
    mutations.archiveInventory.reset();
    setArchiveTarget(null);
  };
  const openArchiveDialog = (target: ArchiveTarget) => {
    mutations.archiveInventory.reset();
    setArchiveTarget(target);
  };

  return (
    <section aria-labelledby="drones-heading" className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold" id="drones-heading">
            Drone và pin
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Quản lý drone và pin được sử dụng cho các kế hoạch bay.
          </p>
        </div>
        <button
          className={primaryButtonClassName}
          onClick={() => openDroneDialog({ type: 'create' })}
          type="button"
        >
          <Plus aria-hidden="true" className="size-4" />
          Thêm drone
        </button>
      </div>

      {droneDialog.type === 'create' || editedDrone !== null ? (
        <DroneFormDialog
          key={editedDrone?.id ?? 'new-drone'}
          drone={editedDrone}
          isCatalogLoading={modelsQuery.isLoading}
          isSaving={mutations.saveDrone.isPending}
          models={modelsQuery.data ?? []}
          onClose={closeDroneDialog}
          onSave={async (droneId, payload: DronePayload) => {
            await mutations.saveDrone.mutateAsync({ droneId, payload });
          }}
        />
      ) : null}

      {batteryDialog.type === 'create' || editedBattery !== null ? (
        <BatteryFormDialog
          key={editedBattery?.id ?? `new-battery-${selection.selectedDroneId ?? 'none'}`}
          battery={editedBattery}
          drones={drones}
          isSaving={mutations.saveBattery.isPending}
          selectedDroneId={selection.selectedDroneId}
          onClose={closeBatteryDialog}
          onSave={async (batteryId, droneId, payload: BatteryPayload) => {
            await mutations.saveBattery.mutateAsync({ batteryId, droneId, payload });
          }}
        />
      ) : null}

      {archiveTarget === null ? null : (
        <ArchiveInventoryDialog
          mutation={mutations.archiveInventory}
          onClose={closeArchiveDialog}
          target={archiveTarget}
        />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)] xl:grid-cols-[minmax(22rem,26rem)_minmax(0,1fr)]">
        <DroneListPanel
          batteries={batteries}
          drones={drones}
          error={dronesQuery.isError ? dronesQuery.error : null}
          isLoading={dronesQuery.isLoading}
          onAddDrone={() => openDroneDialog({ type: 'create' })}
          onRetry={() => void dronesQuery.refetch()}
          onSelectDrone={selection.selectDrone}
          selectedDroneId={selection.selectedDroneId}
        />

        <DroneDetailPanel
          batteries={selection.selectedBatteries}
          batteriesError={batteriesQuery.isError ? batteriesQuery.error : null}
          batteriesLoading={batteriesQuery.isLoading}
          drone={selection.selectedDrone}
          onAddBattery={() => openBatteryDialog({ type: 'create' })}
          onArchiveBattery={(battery) =>
            openArchiveDialog({ kind: 'battery', id: battery.id, name: battery.name })
          }
          onArchiveDrone={() => {
            if (selection.selectedDrone === null) return;
            openArchiveDialog({
              kind: 'drone',
              id: selection.selectedDrone.id,
              name: selection.selectedDrone.displayName,
            });
          }}
          onEditBattery={(battery) => openBatteryDialog({ type: 'edit', batteryId: battery.id })}
          onEditDrone={() => {
            if (selection.selectedDrone !== null) {
              openDroneDialog({ type: 'edit', droneId: selection.selectedDrone.id });
            }
          }}
          onRetryBatteries={() => void batteriesQuery.refetch()}
        />
      </div>
    </section>
  );
}
