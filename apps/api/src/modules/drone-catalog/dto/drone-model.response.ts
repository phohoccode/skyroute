import type { DroneModel } from '../entities/drone-model.entity';

export type DroneModelResponse = Readonly<{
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

export function toDroneModelResponse(model: DroneModel): DroneModelResponse {
  return {
    id: model.id,
    manufacturer: model.manufacturer,
    modelName: model.modelName,
    weightKg: model.weightKg,
    cruiseSpeedMps: model.cruiseSpeedMps,
    maxSpeedMps: model.maxSpeedMps,
    maxWindSpeedMps: model.maxWindSpeedMps,
    nominalFlightMinutes: model.nominalFlightMinutes,
    version: model.version,
  };
}
