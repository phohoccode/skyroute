'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { LoaderCircle, Plus } from 'lucide-react';
import { useRouter } from 'nextjs-toploader/app';
import { useRef } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import {
  FormErrorSummary,
  FormField,
  FormLevelError,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';
import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import { createManualFlightLog } from '../api/flight-log-api';
import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import {
  getManualServerFieldError,
  manualFlightLogSchema,
  optionalNumber,
  type ManualFlightLogFormValues,
} from '../forms/flight-log-form-schema';
import { useFlightLogPlanOptions } from '../hooks/use-flight-log-input-options';
import { FlightLogAnalysisSelector } from './flight-log-analysis-selector';

const inputClassName = fieldControlStyles();
const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

export function FlightLogManualForm({ onClose }: Readonly<{ onClose(): void }>) {
  const { request } = useAuth();
  const router = useRouter();
  const plansQuery = useFlightLogPlanOptions();
  const form = useForm<ManualFlightLogFormValues>({
    defaultValues: {
      actualBatteryEndPercent: '',
      actualBatteryStartPercent: '',
      actualDistanceMeters: '',
      analysisId: '',
      endedAt: '',
      flightPlanId: '',
      notes: '',
      startedAt: '',
      title: '',
    },
    resolver: zodResolver(manualFlightLogSchema),
  });
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const selectedPlanId = useWatch({ control: form.control, name: 'flightPlanId' });
  const selectedAnalysisId = useWatch({ control: form.control, name: 'analysisId' });
  const mutation = useMutation({
    mutationFn: (values: ManualFlightLogFormValues) =>
      createManualFlightLog(request, {
        ...(optionalNumber(values.actualBatteryEndPercent) === undefined
          ? {}
          : { actualBatteryEndPercent: optionalNumber(values.actualBatteryEndPercent) }),
        ...(optionalNumber(values.actualBatteryStartPercent) === undefined
          ? {}
          : { actualBatteryStartPercent: optionalNumber(values.actualBatteryStartPercent) }),
        ...(optionalNumber(values.actualDistanceMeters) === undefined
          ? {}
          : { actualDistanceMeters: optionalNumber(values.actualDistanceMeters) }),
        ...(values.analysisId.length === 0 ? {} : { analysisId: values.analysisId }),
        ...(values.endedAt.length === 0 ? {} : { endedAt: new Date(values.endedAt).toISOString() }),
        flightPlanId: values.flightPlanId,
        ...(values.notes.trim().length === 0 ? {} : { notes: values.notes.trim() }),
        startedAt: new Date(values.startedAt).toISOString(),
        title: values.title.trim(),
      }),
    onError: (error) => {
      const fieldError = getManualServerFieldError(error);
      if (fieldError !== null) {
        form.setError(
          fieldError.field,
          { message: fieldError.message, type: 'server' },
          { shouldFocus: true },
        );
      }
    },
    onSuccess: (log) => router.push(`/flight-logs/${log.id}`),
  });
  const validationIssues: readonly FormValidationIssue[] = [
    ['flightPlanId', 'Kế hoạch bay', 'flight-log-plan'],
    ['title', 'Tiêu đề', 'flight-log-title'],
    ['startedAt', 'Bắt đầu lúc', 'flight-log-started-at'],
    ['endedAt', 'Kết thúc lúc', 'flight-log-ended-at'],
    ['actualDistanceMeters', 'Quãng đường thực tế', 'flight-log-distance'],
    ['actualBatteryStartPercent', 'Pin lúc bắt đầu', 'flight-log-battery-start'],
    ['actualBatteryEndPercent', 'Pin lúc kết thúc', 'flight-log-battery-end'],
    ['notes', 'Ghi chú', 'flight-log-notes'],
  ].flatMap(([field, itemLabel, targetId]) => {
    const message = form.formState.errors[field as keyof ManualFlightLogFormValues]?.message;
    return typeof message === 'string'
      ? [{ id: `manual-${field}`, itemLabel, message, targetId }]
      : [];
  });
  const mappedMutationFieldError = mutation.isError
    ? getManualServerFieldError(mutation.error)
    : null;

  return (
    <section aria-labelledby="manual-log-heading" className="border-y py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="manual-log-heading">
            Thêm nhật ký chuyến bay thủ công
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Nhật ký vẫn ở trạng thái chưa hoàn chỉnh cho đến khi bạn xác nhận.
          </p>
        </div>
        <button
          className={secondaryButtonClassName}
          disabled={mutation.isPending}
          onClick={onClose}
          type="button"
        >
          Hủy
        </button>
      </div>
      <form
        className="mt-5 grid gap-4 md:grid-cols-2"
        noValidate
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        {form.formState.isSubmitted ? (
          <div className="md:col-span-2">
            <FormErrorSummary errors={validationIssues} summaryRef={validationSummaryRef} />
          </div>
        ) : null}
        <Controller
          control={form.control}
          name="flightPlanId"
          render={({ field }) => (
            <FormField
              id="flight-log-plan"
              label="Kế hoạch bay"
              error={form.formState.errors.flightPlanId?.message}
            >
              <select
                {...field}
                className={inputClassName}
                onChange={(event) => {
                  field.onChange(event.target.value);
                  form.setValue('analysisId', '', { shouldDirty: true });
                }}
              >
                <option value="">Chọn kế hoạch bay</option>
                {(plansQuery.data?.items ?? []).map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
        />
        <FlightLogAnalysisSelector
          disabled={mutation.isPending}
          flightPlanId={selectedPlanId}
          onChange={(value) => form.setValue('analysisId', value, { shouldDirty: true })}
          value={selectedAnalysisId}
        />
        <FormField
          id="flight-log-title"
          label="Tiêu đề"
          error={form.formState.errors.title?.message}
        >
          <input className={inputClassName} {...form.register('title')} />
        </FormField>
        <FormField
          id="flight-log-started-at"
          label="Bắt đầu lúc"
          error={form.formState.errors.startedAt?.message}
        >
          <input className={inputClassName} type="datetime-local" {...form.register('startedAt')} />
        </FormField>
        <FormField
          id="flight-log-ended-at"
          label="Kết thúc lúc"
          error={form.formState.errors.endedAt?.message}
        >
          <input className={inputClassName} type="datetime-local" {...form.register('endedAt')} />
        </FormField>
        <FormField
          id="flight-log-distance"
          label="Quãng đường thực tế (mét)"
          error={form.formState.errors.actualDistanceMeters?.message}
        >
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualDistanceMeters')}
          />
        </FormField>
        <FormField
          id="flight-log-battery-start"
          label="Pin lúc bắt đầu (%)"
          error={form.formState.errors.actualBatteryStartPercent?.message}
        >
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryStartPercent')}
          />
        </FormField>
        <FormField
          id="flight-log-battery-end"
          label="Pin lúc kết thúc (%)"
          error={form.formState.errors.actualBatteryEndPercent?.message}
        >
          <input
            className={inputClassName}
            inputMode="decimal"
            {...form.register('actualBatteryEndPercent')}
          />
        </FormField>
        <FormField
          className="md:col-span-2"
          id="flight-log-notes"
          label="Ghi chú"
          error={form.formState.errors.notes?.message}
        >
          <textarea
            className={fieldControlStyles({ className: 'h-auto min-h-24 py-2.5' })}
            {...form.register('notes')}
          />
        </FormField>
        {mutation.isError && mappedMutationFieldError === null ? (
          <div className="md:col-span-2">
            <FormLevelError>{getFlightLogErrorMessage(mutation.error, 'create')}</FormLevelError>
          </div>
        ) : null}
        <div className="md:col-span-2">
          <button
            className={primaryButtonClassName}
            disabled={mutation.isPending || plansQuery.isLoading}
            type="submit"
          >
            {mutation.isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Plus aria-hidden="true" className="size-4" />
            )}
            {mutation.isPending ? 'Đang tạo...' : 'Tạo nhật ký thủ công'}
          </button>
        </div>
      </form>
    </section>
  );
}
