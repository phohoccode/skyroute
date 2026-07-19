import {
  getBatteryEffectiveSpecifications,
  type BatteryEffectiveSpecifications,
} from '../battery-effective-specifications';
import type { Battery } from '../entities/battery.entity';

export type BatteryResponse = Readonly<{
  archived: boolean;
  createdAt: Date;
  cycleCount: number | null;
  effectiveSpecifications: BatteryEffectiveSpecifications;
  id: string;
  name: string;
  updatedAt: Date;
  userDroneId: string;
}>;

export function toBatteryResponse(battery: Battery): BatteryResponse {
  return {
    id: battery.id,
    userDroneId: battery.userDroneId,
    name: battery.name,
    cycleCount: battery.cycleCount,
    archived: battery.archivedAt !== null,
    effectiveSpecifications: getBatteryEffectiveSpecifications(battery, battery.userDrone),
    createdAt: battery.createdAt,
    updatedAt: battery.updatedAt,
  };
}
