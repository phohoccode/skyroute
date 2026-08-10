'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookmarkPlus } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { fieldControlStyles, Input, Textarea } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import { createFlightPlanTemplate } from '../api/flight-plan-template-api';
import { invalidateTemplateCreated } from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import {
  flightPlanTemplateMetadataSchema,
  flightPlanTemplateCategories,
  type FlightPlanTemplateMetadataValues,
} from '../validation/flight-plan-template-schemas';

export function CreateFlightPlanTemplateDialog({
  sourceFlightPlanId,
  sourceFlightPlanName,
}: Readonly<{ sourceFlightPlanId: string; sourceFlightPlanName: string }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const form = useForm<FlightPlanTemplateMetadataValues>({
    defaultValues: { category: 'OTHER', name: sourceFlightPlanName, description: '' },
    resolver: zodResolver(flightPlanTemplateMetadataSchema),
  });
  const mutation = useMutation({
    mutationFn: (values: FlightPlanTemplateMetadataValues) =>
      createFlightPlanTemplate(request, {
        category: values.category,
        sourceFlightPlanId,
        name: values.name.trim(),
        ...(values.description.trim().length === 0
          ? {}
          : { description: values.description.trim() }),
      }),
    onSuccess: async () => {
      form.clearErrors();
      setOpen(false);
      await invalidateTemplateCreated(queryClient);
    },
    onError: (error: unknown) => {
      form.setError('root', { message: getFlightPlanTemplateErrorMessage(error, 'create') });
    },
  });
  const formErrorMessage = form.formState.errors.root?.message?.trim();
  const nameError = form.formState.errors.name?.message;
  const descriptionError = form.formState.errors.description?.message;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (mutation.isPending) return;
        setOpen(nextOpen);
        if (nextOpen) {
          form.reset({ category: 'OTHER', name: sourceFlightPlanName, description: '' });
        }
      }}
    >
      <Button onClick={() => setOpen(true)}>
        <BookmarkPlus aria-hidden="true" className="size-4" />
        Lưu thành mẫu
      </Button>
      <DialogContent closeDisabled={mutation.isPending}>
        <form onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
          <DialogHeader>
            <DialogTitle>Lưu kế hoạch thành mẫu</DialogTitle>
            <DialogDescription>
              SkyRoute lưu một bản chụp lộ trình. Thay đổi kế hoạch nguồn sau này không làm đổi mẫu.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {formErrorMessage ? <FormLevelError>{formErrorMessage}</FormLevelError> : null}
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor={`${fieldId}-category`}>
                Danh mục
              </label>
              <select
                className={fieldControlStyles()}
                id={`${fieldId}-category`}
                {...form.register('category')}
              >
                {flightPlanTemplateCategories.map((category) => (
                  <option key={category.value} value={category.value}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor={`${fieldId}-name`}>
                Tên mẫu
              </label>
              <Input
                aria-describedby={nameError === undefined ? undefined : `${fieldId}-name-error`}
                aria-invalid={nameError === undefined ? undefined : true}
                id={`${fieldId}-name`}
                maxLength={160}
                {...form.register('name')}
              />
              <FieldErrorMessage id={`${fieldId}-name-error`} message={nameError} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor={`${fieldId}-description`}>
                Mô tả (không bắt buộc)
              </label>
              <Textarea
                aria-describedby={
                  descriptionError === undefined ? undefined : `${fieldId}-description-error`
                }
                aria-invalid={descriptionError === undefined ? undefined : true}
                id={`${fieldId}-description`}
                maxLength={1000}
                {...form.register('description')}
              />
              <FieldErrorMessage id={`${fieldId}-description-error`} message={descriptionError} />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button disabled={mutation.isPending} onClick={() => setOpen(false)} type="button">
              Hủy
            </Button>
            <Button
              pending={mutation.isPending}
              pendingLabel="Đang lưu mẫu..."
              type="submit"
              variant="primary"
            >
              Lưu mẫu
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
