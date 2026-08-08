'use client';

import { ArrowLeft, CheckCircle2, CircleAlert, LoaderCircle, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { buttonStyles } from '@web/components/ui/button';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { formatUiDateTime } from '@web/lib/date-time';

import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import { useFlightLogActionMutations } from '../hooks/use-flight-log-action-mutations';
import { useFlightLogDetailQuery } from '../hooks/use-flight-log-queries';
import { FlightLogMappingDialog, MarkInvalidDialog } from './flight-log-detail-dialogs';
import {
  FlightLogActualSection,
  FlightLogComparisonSection,
  FlightLogGovernanceSection,
  FlightLogProcessingSection,
  FlightLogQualitySection,
  FlightLogReferenceSection,
  FlightLogSecuritySection,
} from './flight-log-detail-sections';

const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

function formatDate(value: string | null): string {
  return formatUiDateTime(value, 'Không khả dụng');
}

export function FlightLogDetailPage({ id }: Readonly<{ id: string }>) {
  const [invalidDialogOpen, setInvalidDialogOpen] = useState(false);
  const [mappingDialogOpen, setMappingDialogOpen] = useState(false);
  const detailQuery = useFlightLogDetailQuery(id);
  const { confirmMutation, invalidMutation, invalidate } = useFlightLogActionMutations(
    id,
    async () => {
      setInvalidDialogOpen(false);
      focusMainHeadingAfterDialogClose();
    },
  );

  if (detailQuery.isLoading) return <DetailSkeleton label="Đang tải nhật ký chuyến bay" />;
  if (detailQuery.isError)
    return (
      <QueryErrorState
        error={detailQuery.error}
        onRetry={() => void detailQuery.refetch()}
        resourceName="nhật ký chuyến bay"
      />
    );
  const log = detailQuery.data;
  if (log === undefined) return null;
  const canConfirm = log.readyForConfirmation && log.quality.status === 'INCOMPLETE';

  return (
    <section aria-labelledby="flight-log-title" className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
            href="/flight-logs"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Nhật ký chuyến bay
          </Link>
          <h1 className="mt-3 text-2xl font-semibold" id="flight-log-title">
            {log.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <Link className="hover:underline" href={`/flight-plans/${log.flightPlan.id}`}>
              {log.flightPlan.name}
            </Link>{' '}
            - {log.sourceType === 'CSV_UPLOAD' ? 'Tải lên CSV' : 'Nhập thủ công'} - Đã tạo{' '}
            {formatDate(log.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {log.quality.status === 'INCOMPLETE' ? (
            <button
              className={secondaryButtonClassName}
              onClick={() => setMappingDialogOpen(true)}
              type="button"
            >
              Thay đổi liên kết
            </button>
          ) : null}
          <button
            className={primaryButtonClassName}
            disabled={!canConfirm || confirmMutation.isPending}
            onClick={() => confirmMutation.mutate()}
            type="button"
          >
            {confirmMutation.isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="size-4" />
            )}
            {confirmMutation.isPending ? 'Đang xác nhận...' : 'Xác nhận'}
          </button>
          <button
            className={secondaryButtonClassName}
            disabled={log.quality.status === 'INVALID' || invalidMutation.isPending}
            onClick={() => setInvalidDialogOpen(true)}
            type="button"
          >
            <ShieldAlert aria-hidden="true" className="size-4" />
            Đánh dấu không hợp lệ
          </button>
        </div>
      </div>
      {confirmMutation.isError ? (
        <FormError message={getFlightLogErrorMessage(confirmMutation.error, 'confirm')} />
      ) : null}
      {invalidMutation.isError && !invalidDialogOpen ? (
        <FormError message={getFlightLogErrorMessage(invalidMutation.error, 'mark-invalid')} />
      ) : null}
      <FlightLogSecuritySection log={log} />
      <FlightLogQualitySection log={log} onEditMapping={() => setMappingDialogOpen(true)} />
      <FlightLogComparisonSection log={log} />
      <FlightLogActualSection log={log} />
      <FlightLogReferenceSection log={log} />
      <FlightLogProcessingSection log={log} />
      <FlightLogGovernanceSection />
      {invalidDialogOpen ? (
        <MarkInvalidDialog
          error={
            invalidMutation.isError
              ? getFlightLogErrorMessage(invalidMutation.error, 'mark-invalid')
              : null
          }
          isPending={invalidMutation.isPending}
          onCancel={() => setInvalidDialogOpen(false)}
          onConfirm={(input) => invalidMutation.mutate(input)}
        />
      ) : null}
      {mappingDialogOpen ? (
        <FlightLogMappingDialog
          log={log}
          onCancel={() => setMappingDialogOpen(false)}
          onSaved={async () => {
            setMappingDialogOpen(false);
            await invalidate();
            focusMainHeadingAfterDialogClose();
          }}
        />
      ) : null}
    </section>
  );
}

function FormError({ message }: Readonly<{ message: string }>) {
  return (
    <p className="motion-feedback-enter mt-4 flex gap-2 text-sm text-destructive" role="alert">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}
