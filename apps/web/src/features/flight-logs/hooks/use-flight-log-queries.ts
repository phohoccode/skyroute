import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@web/features/auth/hooks/use-auth';

import { flightLogQueryKeys, getFlightLog, getFlightLogs } from '../api/flight-log-api';
import type { FlightLogDetail, FlightLogListFilter, FlightLogListResponse } from '../types';

const ACTIVE_SCAN_STATUSES = new Set(['QUARANTINED', 'SCAN_QUEUED', 'SCANNING']);
const ACTIVE_PROCESSING_STATUSES = new Set(['QUEUED', 'PROCESSING', 'VALIDATED']);

export const FLIGHT_LOG_POLL_INTERVAL_MS = 3_000;

export function getFlightLogPollInterval(log: FlightLogDetail | undefined): number | false {
  if (log === undefined) return false;
  if (log.quality.status !== 'INCOMPLETE') return false;
  if (log.securityScan !== null && ACTIVE_SCAN_STATUSES.has(log.securityScan.status)) {
    return FLIGHT_LOG_POLL_INTERVAL_MS;
  }
  if (log.processing !== null && ACTIVE_PROCESSING_STATUSES.has(log.processing.status)) {
    return FLIGHT_LOG_POLL_INTERVAL_MS;
  }
  return false;
}

export function useFlightLogsQuery(filter: FlightLogListFilter) {
  const { request, state } = useAuth();
  return useQuery<FlightLogListResponse>({
    enabled: state.status === 'authenticated',
    placeholderData: (previousData) => previousData,
    queryFn: ({ signal }) => getFlightLogs(request, filter, signal),
    queryKey: flightLogQueryKeys.list(filter),
  });
}

export function useFlightLogDetailQuery(id: string) {
  const { request, state } = useAuth();
  return useQuery<FlightLogDetail>({
    enabled: state.status === 'authenticated' && id.length > 0,
    queryFn: ({ signal }) => getFlightLog(request, id, signal),
    queryKey: flightLogQueryKeys.detail(id),
    refetchInterval: (query) => getFlightLogPollInterval(query.state.data),
  });
}
