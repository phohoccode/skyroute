export type DroneModel = Readonly<{
  cruiseSpeedMps: string;
  id: string;
  manufacturer: string;
  maxSpeedMps: string;
  maxWindSpeedMps: string;
  modelName: string;
  nominalFlightMinutes: string;
  version: number;
  weightKg: string;
}>;

export type CustomDroneSpecs = Readonly<{
  cruiseSpeedMps: number;
  maxSpeedMps: number;
  maxWindSpeedMps: number;
  nominalFlightMinutes: number;
  weightKg: number;
}>;

export type UserDrone = Readonly<{
  archived: boolean;
  configuration:
    | Readonly<{ droneModel: DroneModel; type: 'STANDARD' }>
    | Readonly<{
        label: 'User-provided configuration';
        specs: CustomDroneSpecs;
        type: 'CUSTOM';
      }>;
  createdAt: string;
  displayName: string;
  flightPlanSpecification:
    | Readonly<{
        available: true;
        maximumSpeedMps: number;
        source: 'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';
      }>
    | Readonly<{
        available: false;
        reason: 'DRONE_MODEL_UNAVAILABLE' | 'SPECIFICATION_INCOMPLETE';
      }>;
  id: string;
  updatedAt: string;
}>;

export type Battery = Readonly<{
  archived: boolean;
  createdAt: string;
  cycleCount: number | null;
  effectiveSpecifications: Readonly<{
    capacity: Readonly<{
      effectiveMilliampHours: string;
      nominalMilliampHours: string;
      unit: 'mAh';
    }>;
    flightTimeBasis: Readonly<{
      effectiveMinutes: string;
      nominalMinutes: string;
      source: 'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';
      sourceLabel: string;
      unit: 'minutes';
    }>;
    formula: string;
    healthPercent: string;
  }>;
  id: string;
  name: string;
  updatedAt: string;
  userDroneId: string;
}>;

export type DroneMode = 'STANDARD' | 'CUSTOM';

export type DroneFormValues = {
  cruiseSpeedMps: number;
  displayName: string;
  droneModelId: string;
  maxSpeedMps: number;
  maxWindSpeedMps: number;
  mode: DroneMode;
  nominalFlightMinutes: number;
  weightKg: number;
};

export type BatteryFormValues = {
  capacityMilliampHours: number;
  cycleCount?: number;
  healthPercent: number;
  name: string;
  userDroneId: string;
};

export type DronePayload = Readonly<{
  customSpecs?: CustomDroneSpecs;
  displayName: string;
  droneModelId?: string;
}>;

export type BatteryPayload = Readonly<{
  capacityMilliampHours: number;
  cycleCount?: number;
  healthPercent?: number;
  name: string;
}>;
