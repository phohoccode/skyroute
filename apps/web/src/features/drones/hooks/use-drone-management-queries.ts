import { useQuery } from '@tanstack/react-query';

import { droneQueryKeys, getBatteries, getDroneModels, getDrones } from '../api/drone-api';
import type { Battery, UserDrone } from '../types';
import type { RequestWithSession } from '@web/features/auth/api/api-client';

const emptyDrones: readonly UserDrone[] = [];
const emptyBatteries: readonly Battery[] = [];

export function useDroneManagementQueries(request: RequestWithSession, enabled: boolean) {
  const modelsQuery = useQuery({
    queryKey: droneQueryKeys.models,
    queryFn: () => getDroneModels(request),
    enabled,
    retry: false,
  });
  const dronesQuery = useQuery({
    queryKey: droneQueryKeys.drones,
    queryFn: () => getDrones(request),
    enabled,
    retry: false,
  });
  const batteriesQuery = useQuery({
    queryKey: droneQueryKeys.batteries,
    queryFn: () => getBatteries(request),
    enabled: enabled && (dronesQuery.data?.length ?? 0) > 0,
    retry: false,
  });

  return {
    batteries: batteriesQuery.data ?? emptyBatteries,
    batteriesQuery,
    drones: dronesQuery.data ?? emptyDrones,
    dronesQuery,
    modelsQuery,
  };
}
