import { JSON_REQUEST_HEADERS } from '@web/features/auth/api/api-client';
import type { RequestWithSession } from '@web/features/auth/api/api-client';

import type { Battery, BatteryPayload, DroneModel, DronePayload, UserDrone } from '../types';

export const droneQueryKeys = {
  batteries: ['batteries'] as const,
  drones: ['drones'] as const,
  models: ['drone-models'] as const,
};

export function getDroneModels(request: RequestWithSession): Promise<readonly DroneModel[]> {
  return request<readonly DroneModel[]>('/drone-models');
}

export function getDrones(request: RequestWithSession): Promise<readonly UserDrone[]> {
  return request<readonly UserDrone[]>('/drones');
}

export function getBatteries(request: RequestWithSession): Promise<readonly Battery[]> {
  return request<readonly Battery[]>('/batteries');
}

export function createDrone(request: RequestWithSession, input: DronePayload): Promise<UserDrone> {
  return request<UserDrone>('/drones', {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function updateDrone(
  request: RequestWithSession,
  droneId: string,
  input: DronePayload,
): Promise<UserDrone> {
  return request<UserDrone>(`/drones/${droneId}`, {
    method: 'PATCH',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function archiveDrone(request: RequestWithSession, droneId: string): Promise<UserDrone> {
  return request<UserDrone>(`/drones/${droneId}`, { method: 'DELETE' });
}

export function createBattery(
  request: RequestWithSession,
  droneId: string,
  input: BatteryPayload,
): Promise<Battery> {
  return request<Battery>(`/drones/${droneId}/batteries`, {
    method: 'POST',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function updateBattery(
  request: RequestWithSession,
  batteryId: string,
  input: BatteryPayload,
): Promise<Battery> {
  return request<Battery>(`/batteries/${batteryId}`, {
    method: 'PATCH',
    headers: JSON_REQUEST_HEADERS,
    body: JSON.stringify(input),
  });
}

export function archiveBattery(request: RequestWithSession, batteryId: string): Promise<Battery> {
  return request<Battery>(`/batteries/${batteryId}`, { method: 'DELETE' });
}
