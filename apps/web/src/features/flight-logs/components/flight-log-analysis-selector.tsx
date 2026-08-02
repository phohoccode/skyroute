'use client';

import { useEffect, useId, useMemo, useRef } from 'react';
import Link from 'next/link';
import { CircleAlert, LoaderCircle, RefreshCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';

import { buttonStyles } from '@web/components/ui/button';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { formatUiDateTime } from '@web/lib/date-time';

import { flightLogQueryKeys, getFlightLogAnalysisOptions } from '../api/flight-log-api';
import type { FlightLogAnalysisOption } from '../types';

const secondaryButtonClassName = buttonStyles();

type Props = Readonly<{
  disabled?: boolean;
  flightPlanId: string;
  onChange(value: string): void;
  value: string;
}>;

function optionLabel(option: FlightLogAnalysisOption): string {
  const completed = formatUiDateTime(option.completedAt, 'Chưa hoàn thành');
  return `${completed} - Lộ trình phiên bản ${option.routeVersion}${option.recommended ? ' - Đề xuất' : ''}`;
}

export function FlightLogAnalysisSelector({
  disabled = false,
  flightPlanId,
  onChange,
  value,
}: Props) {
  const { request } = useAuth();
  const id = useId();
  const helperId = `${id}-helper`;
  const autoSelectedOption = useRef<string | null>(null);
  const query = useQuery({
    enabled: flightPlanId.length > 0,
    queryFn: ({ signal }) => getFlightLogAnalysisOptions(request, flightPlanId, signal),
    queryKey: flightLogQueryKeys.analysisOptions(flightPlanId),
  });
  const selectable = useMemo(
    () => query.data?.items.filter((option) => option.selectable) ?? [],
    [query.data],
  );

  useEffect(() => {
    if (flightPlanId.length === 0 || query.data === undefined) return;
    const candidate = selectable.length === 1 ? selectable[0] : undefined;
    if (candidate === undefined) return;
    const selectionKey = `${flightPlanId}:${candidate.analysisId}`;
    if (autoSelectedOption.current === selectionKey) return;
    autoSelectedOption.current = selectionKey;
    if (value.length === 0) onChange(candidate.analysisId);
  }, [flightPlanId, onChange, query.data, selectable, value]);

  const routeMismatchOnly =
    query.data !== undefined &&
    selectable.length === 0 &&
    query.data.items.some((option) =>
      option.reasonCodes.includes('ANALYSIS_ROUTE_VERSION_MISMATCH'),
    );

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor={id}>
        Kết quả phân tích để so sánh
      </label>
      <select
        aria-describedby={helperId}
        className={fieldControlStyles()}
        disabled={
          disabled || flightPlanId.length === 0 || query.isLoading || selectable.length === 0
        }
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        <option value="">Chưa liên kết kết quả phân tích</option>
        {selectable.map((option) => (
          <option key={option.analysisId} value={option.analysisId}>
            {optionLabel(option)}
          </option>
        ))}
      </select>
      <div className="text-sm text-muted-foreground" id={helperId}>
        {flightPlanId.length === 0 ? (
          <p>Chọn kế hoạch bay trước để xem các kết quả phân tích có thể sử dụng.</p>
        ) : query.isLoading ? (
          <p aria-live="polite" className="flex items-center gap-2">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            Đang tải kết quả phân tích...
          </p>
        ) : query.isError ? (
          <div className="space-y-2 text-destructive" role="alert">
            <p className="flex gap-2">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Không thể tải kết quả phân tích. Hãy thử lại.
            </p>
            <button
              className={secondaryButtonClassName}
              onClick={() => void query.refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Thử lại
            </button>
          </div>
        ) : selectable.length === 0 ? (
          <div className="space-y-2">
            <p>
              {routeMismatchOnly
                ? 'Các kết quả hiện có thuộc phiên bản lộ trình khác hoặc chưa đủ dữ liệu dự đoán.'
                : 'Kế hoạch này chưa có kết quả phân tích hoàn thành và đủ dữ liệu để so sánh.'}
            </p>
            <Link
              className="font-medium text-primary hover:underline"
              href={`/flight-plans/${flightPlanId}`}
            >
              Mở kế hoạch để chạy phân tích
            </Link>
          </div>
        ) : (
          <p>
            Bạn có thể lưu nhật ký khi chưa liên kết, nhưng cần chọn một kết quả đã hoàn thành trước
            khi xác nhận.
          </p>
        )}
      </div>
    </div>
  );
}
