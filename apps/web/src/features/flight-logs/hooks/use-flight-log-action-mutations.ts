import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import { invalidateTemplateConfirmedFlightMetrics } from '@web/features/flight-plan-templates/cache/flight-plan-template-cache';

import { confirmFlightLog, flightLogQueryKeys, markFlightLogInvalid } from '../api/flight-log-api';

export type MarkFlightLogInvalidInput = Readonly<{
  notes?: string;
  reasonCode: 'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE';
}>;

export function useFlightLogActionMutations(
  id: string,
  onMarkedInvalid: () => void | Promise<void>,
) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ exact: true, queryKey: flightLogQueryKeys.detail(id) }),
      queryClient.invalidateQueries({ queryKey: flightLogQueryKeys.lists }),
      invalidateTemplateConfirmedFlightMetrics(queryClient),
    ]);
  };
  const confirmMutation = useMutation({
    mutationFn: () => confirmFlightLog(request, id),
    onSuccess: invalidate,
  });
  const invalidMutation = useMutation({
    mutationFn: (input: MarkFlightLogInvalidInput) => markFlightLogInvalid(request, id, input),
    onSuccess: async () => {
      await invalidate();
      await onMarkedInvalid();
    },
  });

  return { confirmMutation, invalidMutation, invalidate };
}
