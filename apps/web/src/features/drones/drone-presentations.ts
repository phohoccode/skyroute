import { Archive, CircleCheck } from 'lucide-react';

import type { StatusPresentation } from '@web/components/status/status-presentation';
import { formatUiNumber } from '@web/lib/date-time';

import type { Battery, UserDrone } from './types';

type InventoryLifecycle = 'ACTIVE' | 'ARCHIVED';
type BatterySpecificationSource = Battery['effectiveSpecifications']['flightTimeBasis']['source'];

export const inventoryLifecyclePresentations = {
  ACTIVE: { icon: CircleCheck, label: 'Đang hoạt động', variant: 'success' },
  ARCHIVED: { icon: Archive, label: 'Đã lưu trữ', variant: 'inactive' },
} satisfies Record<InventoryLifecycle, StatusPresentation>;

export const batterySpecificationSourceLabels = {
  STANDARD_MODEL: 'Từ danh mục SkyRoute',
  USER_PROVIDED_CONFIGURATION: 'Do người dùng cung cấp',
} satisfies Record<BatterySpecificationSource, string>;

export function getInventoryLifecycle(archived: boolean): InventoryLifecycle {
  return archived ? 'ARCHIVED' : 'ACTIVE';
}

export function getDroneConfigurationLabel(drone: UserDrone): string {
  return drone.configuration.type === 'STANDARD'
    ? 'Từ danh mục SkyRoute'
    : 'Do người dùng cung cấp';
}

export function getDroneConfigurationName(drone: UserDrone): string {
  if (drone.configuration.type === 'CUSTOM') return 'Drone tùy chỉnh';
  const model = drone.configuration.droneModel;
  return `${model.manufacturer} ${model.modelName} v${model.version}`;
}

export function formatActiveBatteryCount(count: number): string {
  if (count === 0) return 'Chưa có pin hoạt động';
  return `${formatUiNumber(count)} pin đang hoạt động`;
}

export function formatMetric(value: number | string, unit: string): string {
  return `${formatUiNumber(Number(value))} ${unit}`;
}

export function formatBatteryHealth(value: string): string {
  return `${formatUiNumber(Number(value))}%`;
}
