'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@web/components/ui/button';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  flightPlanTemplateQueryKeys,
  saveFlightPlanTemplate,
  unsaveFlightPlanTemplate,
} from '../api/flight-plan-template-api';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplateListItem } from '../types';

export function FlightPlanTemplateSaveButton({
  template,
}: Readonly<{ template: FlightPlanTemplateListItem }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const mutation = useMutation<Readonly<{ saved: boolean }>>({
    mutationFn: () =>
      template.savedByCurrentUser
        ? unsaveFlightPlanTemplate(request, template.id)
        : saveFlightPlanTemplate(request, template.id),
    onSuccess: async () => {
      setFeedback(template.savedByCurrentUser ? 'Đã bỏ lưu mẫu.' : 'Đã lưu mẫu.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.publicAll }),
        queryClient.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.savedAll }),
        queryClient.invalidateQueries({
          queryKey: flightPlanTemplateQueryKeys.detail(template.id),
        }),
      ]);
    },
    onError: (error: unknown) => setFeedback(getFlightPlanTemplateErrorMessage(error, 'save')),
  });

  if (template.isOwner || template.status !== 'PUBLISHED') return null;
  const saved = template.savedByCurrentUser;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        aria-label={`${saved ? 'Bỏ lưu' : 'Lưu'} mẫu ${template.name}`}
        aria-pressed={saved}
        onClick={() => {
          setFeedback(null);
          mutation.mutate();
        }}
        pending={mutation.isPending}
        pendingLabel="Đang cập nhật..."
        size="sm"
      >
        {saved ? (
          <BookmarkCheck aria-hidden="true" className="size-4" />
        ) : (
          <Bookmark aria-hidden="true" className="size-4" />
        )}
        {saved ? 'Đã lưu' : 'Lưu'}
      </Button>
      {feedback === null ? null : (
        <span className="text-xs text-muted-foreground" role="status">
          {feedback}
        </span>
      )}
    </span>
  );
}
