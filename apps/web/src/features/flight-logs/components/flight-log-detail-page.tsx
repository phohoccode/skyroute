'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Clock3,
  LoaderCircle,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import {
  confirmFlightLog,
  flightLogQueryKeys,
  getFlightLog,
  markFlightLogInvalid,
  updateFlightLogMapping,
} from '../api/flight-log-api';
import { getFlightLogErrorMessage } from '../errors/flight-log-error-messages';
import type { FlightLogConfirmationReasonCode, FlightLogDetail } from '../types';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { formatUiDateTime, formatUiNumber } from '@web/lib/date-time';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { StatusBadge } from '@web/components/status/status-badge';
import { notApplicableStatusPresentation } from '@web/components/status/status-presentation';
import {
  getFlightLogCsvIssueLabel,
  getFlightLogMetricLabel,
  getFlightLogMetricPresentation,
  getFlightLogProcessingFailureMessage,
  getFlightLogProcessingPresentation,
  getFlightLogQualityReasonLabel,
  getFlightLogQualityPresentation,
  getFlightLogScanPresentation,
} from '../status-presentations';
import { buttonStyles } from '@web/components/ui/button';
import {
  flightPlanQueryKeys,
  flightPlanSelectionFilter,
  getFlightPlans,
} from '@web/features/flight-plans/api/flight-plan-api';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { FlightLogAnalysisSelector } from './flight-log-analysis-selector';

const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

function formatDate(value: string | null): string {
  return formatUiDateTime(value, 'Không khả dụng');
}

function numberWithUnit(value: string | null, unit: string): string {
  if (value === null) return 'Không khả dụng';
  if (unit === 'percentage_points') return `${value} điểm phần trăm`;
  if (unit === 'seconds') return `${value} giây`;
  if (unit === 'meters') return `${value} m`;
  return `${value} ${unit}`;
}

const confirmationMessages: Record<
  FlightLogConfirmationReasonCode,
  Readonly<{ message: string; title: string }>
> = {
  ACTUAL_BATTERY_MISSING: {
    message: 'Bổ sung phần trăm pin lúc bắt đầu và kết thúc trước khi xác nhận.',
    title: 'Thiếu dữ liệu pin thực tế',
  },
  ACTUAL_DISTANCE_MISSING: {
    message: 'Nhật ký chưa có quãng đường thực tế để so sánh.',
    title: 'Thiếu quãng đường thực tế',
  },
  ACTUAL_DURATION_MISSING: {
    message: 'Nhật ký chưa có thời lượng thực tế để so sánh.',
    title: 'Thiếu thời lượng thực tế',
  },
  ANALYSIS_ROUTE_VERSION_MISMATCH: {
    message: 'Kết quả phân tích đã chọn thuộc phiên bản lộ trình khác.',
    title: 'Phiên bản lộ trình không khớp',
  },
  CSV_PROCESSING_INCOMPLETE: {
    message: 'Dữ liệu chuyến bay đang được xử lý. Bạn có thể xác nhận sau khi hoàn tất.',
    title: 'Đang xử lý dữ liệu thực tế',
  },
  CSV_SECURITY_SCAN_INCOMPLETE: {
    message: 'Tệp nguồn phải hoàn tất quét bảo mật trước khi nhật ký có thể được xác nhận.',
    title: 'Đang kiểm tra tệp nguồn',
  },
  GPS_ANOMALY_REVIEW_REQUIRED: {
    message: 'Dữ liệu GPS có cảnh báo nhảy vị trí và cần được xem xét trước khi xác nhận.',
    title: 'Cần xem xét dữ liệu GPS',
  },
  MISSING_ANALYSIS: {
    message: 'Hãy liên kết nhật ký với một kết quả phân tích đã hoàn thành.',
    title: 'Chưa có kết quả dự đoán để so sánh',
  },
  MISSING_PREDICTED_DATA: {
    message: 'Kết quả phân tích đã chọn không có đủ dữ liệu dự đoán để so sánh.',
    title: 'Thiếu dữ liệu dự đoán',
  },
};

function QualitySummary({
  log,
  onEditMapping,
}: Readonly<{ log: FlightLogDetail; onEditMapping(): void }>) {
  const Icon =
    log.quality.status === 'CONFIRMED'
      ? CheckCircle2
      : log.quality.status === 'INVALID'
        ? ShieldAlert
        : Clock3;
  return (
    <section aria-labelledby="flight-log-status-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="flight-log-status-heading">
        Chất lượng và xử lý
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="flex gap-3">
          <Icon aria-hidden="true" className="mt-0.5 size-5 text-primary" />
          <div>
            <StatusBadge
              prefix="Chất lượng"
              presentation={getFlightLogQualityPresentation(log.quality.status)}
            />
            <p className="mt-1 text-sm text-muted-foreground">
              Lý do: {getFlightLogQualityReasonLabel(log.quality.reasonCode)}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Đã cập nhật {formatDate(log.quality.updatedAt)}
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <Clock3 aria-hidden="true" className="mt-0.5 size-5 text-primary" />
          <div>
            <StatusBadge
              prefix="Xử lý"
              presentation={
                log.processing === null
                  ? notApplicableStatusPresentation
                  : getFlightLogProcessingPresentation(log.processing.status)
              }
            />
            <p className="mt-1 text-sm text-muted-foreground">
              {getFlightLogProcessingFailureMessage(log.processing?.failureCode ?? null)}
            </p>
            {log.processing?.startedAt === null || log.processing === null ? null : (
              <p className="mt-1 text-sm text-muted-foreground">
                Đã bắt đầu {formatDate(log.processing.startedAt)}
              </p>
            )}
          </div>
        </div>
      </div>
      {log.quality.status === 'INCOMPLETE' && log.confirmationEligibility.primaryReason !== null ? (
        <div className="mt-5 border-l-4 border-warning bg-warning/10 p-4" role="status">
          <p className="font-medium">
            {confirmationMessages[log.confirmationEligibility.primaryReason].title}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {confirmationMessages[log.confirmationEligibility.primaryReason].message}
          </p>
          {[
            'MISSING_ANALYSIS',
            'ANALYSIS_ROUTE_VERSION_MISMATCH',
            'MISSING_PREDICTED_DATA',
          ].includes(log.confirmationEligibility.primaryReason) ? (
            <button
              className={`${secondaryButtonClassName} mt-3`}
              onClick={onEditMapping}
              type="button"
            >
              Chọn kết quả phân tích
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function SecurityScanSummary({ log }: Readonly<{ log: FlightLogDetail }>) {
  const scan = log.securityScan;
  if (scan === null) return null;
  const cleanDescription =
    scan.assurance === 'LIVE_ANTIVIRUS'
      ? 'Tệp đã được kiểm tra và có thể tiếp tục xử lý.'
      : scan.assurance === 'TEST_SCANNER'
        ? 'Kết quả này được tạo bởi bộ quét kiểm thử, không phải phần mềm chống mã độc thực tế.'
        : 'Không xác định được phần mềm đã dùng để kiểm tra tệp này.';
  const descriptions = {
    CLEAN: cleanDescription,
    INFECTED: 'Hệ thống phát hiện nội dung không an toàn trong tệp.',
    LEGACY_TRUSTED: 'Tệp này được chấp nhận theo quy trình cũ trước khi có bước quét hiện tại.',
    QUARANTINED: 'Tệp đang được cách ly để chờ quét bảo mật.',
    SCANNING: 'Tệp đang được quét bảo mật và chưa được xử lý.',
    SCAN_FAILED: 'Không thể quét tệp. Tệp vẫn được cách ly; hãy tải lại sau.',
    SCAN_QUEUED: 'Tệp đang chờ quét bảo mật.',
  } as const;
  return (
    <section aria-labelledby="security-scan-heading" className="border-b py-6" role="status">
      <div className="flex gap-3">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 text-primary" />
        <div>
          <h2 className="text-lg font-semibold" id="security-scan-heading">
            Quét bảo mật
          </h2>
          <StatusBadge
            presentation={getFlightLogScanPresentation(scan.status, scan.assurance)}
            size="md"
          />
          <p className="mt-1 text-sm text-muted-foreground">{descriptions[scan.status]}</p>
          {scan.status === 'INFECTED' || scan.status === 'SCAN_FAILED' ? (
            <Link
              className="motion-action mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              href="/flight-logs?upload=1"
            >
              <Upload aria-hidden="true" className="size-4" />
              Tải tệp khác lên
            </Link>
          ) : null}
          {scan.startedAt === null ? null : (
            <p className="mt-1 text-sm text-muted-foreground">
              Đã bắt đầu quét {formatDate(scan.startedAt)}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function MetricTable({ log }: Readonly<{ log: FlightLogDetail }>) {
  const metrics = log.metrics;
  if (metrics.length === 0)
    return (
      <p className="mt-3 text-sm text-muted-foreground">
        Chỉ số sẽ có sau khi nhật ký từ CSV xử lý xong.
      </p>
    );
  return (
    <div className="mt-4 overflow-x-auto border">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-muted text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-4 py-3">Chỉ số</th>
            <th className="px-4 py-3">Dự đoán</th>
            <th className="px-4 py-3">Thực tế</th>
            <th className="px-4 py-3">Sai số tuyệt đối</th>
            <th className="px-4 py-3">Sai số phần trăm</th>
            <th className="px-4 py-3">Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => (
            <tr className="border-t" key={metric.code}>
              <th className="px-4 py-3 font-medium" scope="row">
                {getFlightLogMetricLabel(metric.code)}
              </th>
              <td className="px-4 py-3">
                {metric.predictedValue === null
                  ? log.analysisId === null
                    ? 'Chưa chọn kết quả phân tích'
                    : 'Kết quả đã chọn thiếu dữ liệu'
                  : numberWithUnit(metric.predictedValue, metric.unit)}
              </td>
              <td className="px-4 py-3">{numberWithUnit(metric.actualValue, metric.unit)}</td>
              <td className="px-4 py-3">{numberWithUnit(metric.absoluteError, metric.unit)}</td>
              <td className="px-4 py-3">
                {metric.status === 'UNDEFINED_PERCENTAGE'
                  ? 'Không xác định (giá trị thực tế bằng 0)'
                  : metric.percentageError === null
                    ? 'Không khả dụng'
                    : `${metric.percentageError}%`}
              </td>
              <td className="px-4 py-3">
                <StatusBadge presentation={getFlightLogMetricPresentation(metric.status)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActualSummary({ log }: Readonly<{ log: FlightLogDetail }>) {
  return (
    <section aria-labelledby="actual-summary-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="actual-summary-heading">
        Tóm tắt chuyến bay thực tế
      </h2>
      <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Definition label="Mẫu dữ liệu" value={String(log.sampleCount)} />
        <Definition label="Bắt đầu" value={formatDate(log.actual.startedAt)} />
        <Definition label="Kết thúc" value={formatDate(log.actual.endedAt)} />
        <Definition
          label="Thời lượng"
          value={numberWithUnit(log.actual.durationSeconds, 'seconds')}
        />
        <Definition
          label="Quãng đường"
          value={numberWithUnit(log.actual.distanceMeters, 'meters')}
        />
        <Definition
          label="Pin lúc bắt đầu"
          value={numberWithUnit(log.actual.batteryStartPercent, 'percentage_points')}
        />
        <Definition
          label="Pin lúc kết thúc"
          value={numberWithUnit(log.actual.batteryEndPercent, 'percentage_points')}
        />
        <Definition
          label="Pin đã tiêu thụ"
          value={numberWithUnit(log.actual.batteryConsumedPercent, 'percentage_points')}
        />
      </dl>
    </section>
  );
}

function ReferenceSummary({ log }: Readonly<{ log: FlightLogDetail }>) {
  const snapshot = log.predictionSnapshot;
  return (
    <section aria-labelledby="prediction-reference-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="prediction-reference-heading">
        Tham chiếu dự đoán
      </h2>
      {snapshot === null ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Nhật ký chuyến bay này không có tham chiếu dự đoán lịch sử phù hợp.
        </p>
      ) : (
        <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Definition
            label="Hoàn thành phân tích"
            value={formatDate(snapshot.analysisCompletedAt)}
          />
          <Definition label="Phiên bản lộ trình lịch sử" value={String(snapshot.routeVersion)} />
          <Definition
            label="Công thức pin"
            value={snapshot.batteryFormulaVersion ?? 'Không khả dụng'}
          />
          <Definition label="Phiên bản quy tắc" value={snapshot.ruleVersion} />
        </dl>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        So sánh này dùng kết quả dự đoán đã lưu cùng nhật ký chuyến bay, không dùng kế hoạch bay
        hiện tại.
      </p>
    </section>
  );
}

function ProcessingAndSource({ log }: Readonly<{ log: FlightLogDetail }>) {
  const validation = log.validationSummary;
  const issueCounts =
    typeof validation.issueCounts === 'object' && validation.issueCounts !== null
      ? validation.issueCounts
      : null;
  return (
    <section aria-labelledby="validation-heading" className="border-b py-6">
      <h2 className="text-lg font-semibold" id="validation-heading">
        Xác thực và nguồn
      </h2>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-medium">Xác thực tệp tải lên</h3>
          <dl className="mt-3 grid gap-2 text-sm">
            <Definition
              label="Schema"
              value={String(validation.schemaVersion ?? 'Không khả dụng')}
            />
            <Definition
              label="Phiên bản kiểm tra"
              value={String(validation.validatorVersion ?? 'Không khả dụng')}
            />
            <Definition
              label="Số dòng kiểm tra ban đầu"
              value={String(validation.rowCount ?? 'Không khả dụng')}
            />
            <Definition label="Cảnh báo" value={String(validation.warningCount ?? 0)} />
          </dl>
          {issueCounts === null ? null : (
            <p className="mt-3 text-sm text-muted-foreground">
              Vấn đề:{' '}
              {Object.keys(issueCounts).length === 0
                ? 'Không có'
                : Object.keys(issueCounts).map(getFlightLogCsvIssueLabel).join('; ')}
            </p>
          )}
        </div>
        <div>
          <h3 className="font-medium">Tệp nguồn</h3>
          {log.sourceFile === null ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Không có tệp nguồn liên kết với bản ghi thủ công này.
            </p>
          ) : (
            <dl className="mt-3 grid gap-2 text-sm">
              <Definition label="Tên tệp" value={log.sourceFile.filename} />
              <Definition
                label="Kích thước"
                value={`${formatUiNumber(log.sourceFile.sizeBytes)} byte`}
              />
              <Definition label="Schema" value={log.sourceFile.schemaVersion} />
              <Definition label="Mã kiểm tra" value={`${log.sourceFile.checksumPrefix}...`} />
              <Definition label="Đã tải lên" value={formatDate(log.sourceFile.uploadedAt)} />
            </dl>
          )}
          {log.processing === null ? null : (
            <p className="mt-3 text-sm text-muted-foreground">
              Phiên bản xử lý:{' '}
              {String(log.processing.summary.processingVersion ?? 'Không khả dụng')} - Số dòng đã xử
              lý thành công: {String(log.processing.summary.rowsNormalized ?? 'Không khả dụng')}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function Definition({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}

function MarkInvalidDialog({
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

function FlightLogMappingDialog({
  log,
  onCancel,
  onSaved,
}: Readonly<{ log: FlightLogDetail; onCancel(): void; onSaved(): Promise<void> }>) {
  const { request } = useAuth();
  const [flightPlanId, setFlightPlanId] = useState(log.flightPlanId);
  const [analysisId, setAnalysisId] = useState(log.analysisId ?? '');
  const plansQuery = useQuery({
    queryFn: () => getFlightPlans(request, flightPlanSelectionFilter),
    queryKey: flightPlanQueryKeys.list(flightPlanSelectionFilter),
  });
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

export function FlightLogDetailPage({ id }: Readonly<{ id: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [invalidDialogOpen, setInvalidDialogOpen] = useState(false);
  const [mappingDialogOpen, setMappingDialogOpen] = useState(false);
  const detailQuery = useQuery({
    queryKey: flightLogQueryKeys.detail(id),
    queryFn: () => getFlightLog(request, id),
    enabled: state.status === 'authenticated',
    refetchInterval: (query) => {
      const scanStatus = query.state.data?.securityScan?.status;
      if (scanStatus === 'QUARANTINED' || scanStatus === 'SCAN_QUEUED' || scanStatus === 'SCANNING')
        return 3_000;
      const status = query.state.data?.processing?.status;
      return status === 'QUEUED' || status === 'PROCESSING' || status === 'VALIDATED'
        ? 3_000
        : false;
    },
  });
  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: flightLogQueryKeys.detail(id), exact: true }),
      queryClient.invalidateQueries({ queryKey: flightLogQueryKeys.all }),
    ]);
  };
  const confirmMutation = useMutation({
    mutationFn: () => confirmFlightLog(request, id),
    onSuccess: invalidate,
  });
  const invalidMutation = useMutation({
    mutationFn: (
      input: Readonly<{
        notes?: string;
        reasonCode: 'MANUAL_DATA_DISPUTED' | 'USER_REPORTED_INACCURATE';
      }>,
    ) => markFlightLogInvalid(request, id, input),
    onSuccess: async () => {
      setInvalidDialogOpen(false);
      await invalidate();
      focusMainHeadingAfterDialogClose();
    },
  });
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
      <SecurityScanSummary log={log} />
      <QualitySummary log={log} onEditMapping={() => setMappingDialogOpen(true)} />
      <section aria-labelledby="metrics-heading" className="border-b py-6">
        <h2 className="text-lg font-semibold" id="metrics-heading">
          Dự đoán và thực tế
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Sai số phần trăm không được xác định khi giá trị thực tế bằng 0.
        </p>
        <MetricTable log={log} />
      </section>
      <ActualSummary log={log} />
      <ReferenceSummary log={log} />
      <ProcessingAndSource log={log} />
      <section aria-labelledby="governance-heading" className="py-6">
        <h2 className="text-lg font-semibold" id="governance-heading">
          Quản trị dữ liệu
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Nhật ký chuyến bay dùng để so sánh kết quả dự đoán với dữ liệu bay thực tế. Dữ liệu này
          chỉ phục vụ việc đối chiếu và đánh giá độ chính xác, không tự động thay đổi công thức tính
          pin, quy tắc an toàn hoặc mô hình của hệ thống. Những nhật ký chưa được xác nhận hoặc đã
          bị đánh dấu không hợp lệ sẽ không được sử dụng trong đánh giá chính thức.
        </p>
      </section>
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
