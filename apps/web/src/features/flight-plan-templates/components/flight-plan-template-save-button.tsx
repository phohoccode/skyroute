'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@web/components/ui/button';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import { saveFlightPlanTemplate, unsaveFlightPlanTemplate } from '../api/flight-plan-template-api';
import { invalidateTemplateSave } from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplateListItem } from '../types';

export function FlightPlanTemplateSaveButton({
  template,
}: Readonly<{ template: FlightPlanTemplateListItem }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation<Readonly<{ saved: boolean }>>({
    mutationFn: () =>
      template.savedByCurrentUser
        ? unsaveFlightPlanTemplate(request, template.id)
        : saveFlightPlanTemplate(request, template.id),
    onSuccess: async () => {
      await invalidateTemplateSave(queryClient, template.id);
    },
    onError: (error: unknown) => {},
  });

  if (template.isOwner || template.status !== 'PUBLISHED') return null;
  const saved = template.savedByCurrentUser;
  return (
    <Button
      aria-label={`${saved ? 'Bỏ lưu' : 'Lưu'} mẫu ${template.name}`}
      aria-pressed={saved}
      onClick={() => {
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
  );
}
