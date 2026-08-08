import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import {
  flightPlanQueryKeys,
  flightPlanSelectionFilter,
  getFlightPlans,
} from '@web/features/flight-plans/api/flight-plan-api';

import { flightLogQueryKeys, getFlightLogAnalysisOptions } from '../api/flight-log-api';

export function useFlightLogPlanOptions() {
  const { request } = useAuth();
  return useQuery({
    queryFn: () => getFlightPlans(request, flightPlanSelectionFilter),
    queryKey: flightPlanQueryKeys.list(flightPlanSelectionFilter),
  });
}

export function useFlightLogAnalysisOptions(flightPlanId: string) {
  const { request } = useAuth();
  return useQuery({
    enabled: flightPlanId.length > 0,
    queryFn: ({ signal }) => getFlightLogAnalysisOptions(request, flightPlanId, signal),
    queryKey: flightLogQueryKeys.analysisOptions(flightPlanId),
  });
}
