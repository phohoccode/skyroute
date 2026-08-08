'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { FormLevelError } from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import { updateFlightLogMapping } from '../api/flight-log-api';
import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import { useFlightLogPlanOptions } from '../hooks/use-flight-log-input-options';
import type { FlightLogDetail } from '../types';
import { FlightLogAnalysisSelector } from './flight-log-analysis-selector';

function FormError({ message }: Readonly<{ message: string }>) {
  return <FormLevelError>{message}</FormLevelError>;
}

export function MarkInvalidDialog({
  error,
  isPending,
  onCancel,
  onConfirm,
}: Readonly<{
  isPending: boolean;
  onCancel(): void;
  onConfirm(
    input: Readonly<{
      notes?: string;
      reasonCode: 'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE';
    }>,
  ): void;
  error: string | null;
}>) {
  const [reasonCode, setReasonCode] = useState<'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE'>(
    'USER_REPORTED_INACCURATE',
  );
  const [notes, setNotes] = useState('');
  return (
    <ConfirmationDialog
      actionLabel="Đánh dấu không hợp lệ"
      description="Dữ liệu vẫn được lưu để kiểm toán nhưng không đủ điều kiện dùng cho đánh giá chính thức."
      intent="caution"
      onConfirm={() =>
        onConfirm({
          ...(notes.trim().length === 0 ? {} : { notes: notes.trim() }),
          reasonCode,
        })
      }
      onOpenChange={(open) => !open && onCancel()}
      open
      pending={isPending}
      pendingLabel="Đang đánh dấu..."
      title="Đánh dấu nhật ký chuyến bay không hợp lệ?"
    >
      <div className="space-y-4">
        <label className="block text-sm font-medium">
          Lý do
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3"
            onChange={(event) => setReasonCode(event.target.value as typeof reasonCode)}
            value={reasonCode}
          >
            <option value="USER_REPORTED_INACCURATE">Được báo cáo là không chính xác</option>
            <option value="MANUAL_DATA_DISPUTED">Dữ liệu thủ công có tranh chấp</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Ghi chú (không bắt buộc)
          <textarea
            className="mt-1 min-h-20 w-full rounded-md border bg-background p-3"
            onChange={(event) => setNotes(event.target.value)}
            value={notes}
          />
        </label>
        {error === null ? null : <FormError message={error} />}
      </div>
    </ConfirmationDialog>
  );
}

export function FlightLogMappingDialog({
  log,
  onCancel,
  onSaved,
}: Readonly<{ log: FlightLogDetail; onCancel(): void; onSaved(): Promise<void> }>) {
  const { request } = useAuth();
  const [flightPlanId, setFlightPlanId] = useState(log.flightPlanId);
  const [analysisId, setAnalysisId] = useState(log.analysisId ?? '');
  const plansQuery = useFlightLogPlanOptions();
  const mutation = useMutation({
    mutationFn: () =>
      updateFlightLogMapping(request, log.id, {
        analysisId: analysisId.length === 0 ? null : analysisId,
        flightPlanId,
      }),
    onSuccess: onSaved,
  });

  return (
    <ConfirmationDialog
      actionDisabled={flightPlanId.length === 0 || analysisId.length === 0}
      actionLabel="Lưu liên kết"
      description="Thay đổi liên kết sẽ tính lại phần so sánh nhưng giữ nguyên dữ liệu thực tế, tệp nguồn và kết quả quét."
      onConfirm={() => mutation.mutate()}
      onOpenChange={(open) => !open && onCancel()}
      open
      pending={mutation.isPending}
      pendingLabel="Đang lưu..."
      size="lg"
      title="Liên kết kết quả phân tích"
    >
      <div className="space-y-5 py-1">
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="flight-log-mapping-plan">
            Kế hoạch bay
          </label>
          <select
            className={fieldControlStyles()}
            disabled={plansQuery.isLoading || mutation.isPending}
            id="flight-log-mapping-plan"
            onChange={(event) => {
              setFlightPlanId(event.target.value);
              setAnalysisId('');
              mutation.reset();
            }}
            value={flightPlanId}
          >
            <option value="">Chọn kế hoạch bay</option>
            {(plansQuery.data?.items ?? []).map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </div>
        <FlightLogAnalysisSelector
          disabled={mutation.isPending}
          flightPlanId={flightPlanId}
          onChange={(value) => {
            setAnalysisId(value);
            mutation.reset();
          }}
          value={analysisId}
        />
        {mutation.isError ? (
          <FormError message={getFlightLogErrorMessage(mutation.error, 'link')} />
        ) : null}
      </div>
    </ConfirmationDialog>
  );
}
