'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, GitBranch, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';

import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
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
import { fieldControlStyles } from '@web/components/ui/form-controls';
import {
  flightPlanQueryKeys,
  flightPlanSelectionFilter,
  getFlightPlans,
} from '@web/features/flight-plans/api/flight-plan-api';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  createFlightPlanTemplateVersion,
  discardFlightPlanTemplateVersion,
  flightPlanTemplateQueryKeys,
  getFlightPlanTemplateVersion,
  getFlightPlanTemplateVersions,
  publishFlightPlanTemplateVersion,
} from '../api/flight-plan-template-api';
import {
  invalidateTemplateVersionDraft,
  invalidateTemplateVersionPublished,
} from '../cache/flight-plan-template-cache';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplate, FlightPlanTemplateVersionListItem } from '../types';
import { FlightPlanTemplatePoiEditor } from './flight-plan-template-poi-editor';

type ConfirmAction = Readonly<{
  kind: 'discard' | 'publish';
  version: FlightPlanTemplateVersionListItem;
}>;

function versionLabel(version: FlightPlanTemplateVersionListItem): string {
  if (version.isPending) return `Phiên bản ${version.versionNumber} - đang chờ`;
  if (version.isCurrent) return `Phiên bản ${version.versionNumber} - hiện tại`;
  return `Phiên bản ${version.versionNumber} - lịch sử`;
}

export function FlightPlanTemplateVersionPanel({
  template,
}: Readonly<{ template: FlightPlanTemplate }>) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [sourceFlightPlanId, setSourceFlightPlanId] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const versionsQuery = useQuery({
    queryKey: flightPlanTemplateQueryKeys.versions(template.id),
    queryFn: () => getFlightPlanTemplateVersions(request, template.id),
  });
  const sourcePlansQuery = useQuery({
    enabled: createOpen,
    queryKey: flightPlanQueryKeys.list(flightPlanSelectionFilter),
    queryFn: ({ signal }) => getFlightPlans(request, flightPlanSelectionFilter, signal),
  });
  const eligiblePlans = useMemo(
    () => sourcePlansQuery.data?.items.filter((plan) => plan.routeComplete && !plan.archived) ?? [],
    [sourcePlansQuery.data],
  );
  const previewVersionId =
    selectedVersionId ??
    versionsQuery.data?.find((version) => version.isPending)?.id ??
    versionsQuery.data?.find((version) => version.isCurrent)?.id ??
    null;
  const previewQuery = useQuery({
    enabled: previewVersionId !== null,
    queryKey: flightPlanTemplateQueryKeys.version(template.id, previewVersionId ?? ''),
    queryFn: () => getFlightPlanTemplateVersion(request, template.id, previewVersionId ?? ''),
  });
  const createMutation = useMutation({
    mutationFn: () => createFlightPlanTemplateVersion(request, template.id, { sourceFlightPlanId }),
    onSuccess: async (version) => {
      setCreateOpen(false);
      setSourceFlightPlanId('');
      setSelectedVersionId(version.id);
      setFeedback(`Đã tạo phiên bản ${version.versionNumber} đang chờ.`);
      await invalidateTemplateVersionDraft(queryClient, template.id);
    },
    onError: (error: unknown) =>
      setFeedback(getFlightPlanTemplateErrorMessage(error, 'create-version')),
  });
  const publishMutation = useMutation({
    mutationFn: (versionId: string) =>
      publishFlightPlanTemplateVersion(request, template.id, versionId),
    onSuccess: async (version) => {
      setConfirmAction(null);
      setSelectedVersionId(version.id);
      setFeedback(`Phiên bản ${version.versionNumber} hiện là phiên bản đang dùng.`);
      await invalidateTemplateVersionPublished(queryClient, template.id);
    },
    onError: (error: unknown) =>
      setFeedback(getFlightPlanTemplateErrorMessage(error, 'publish-version')),
  });
  const discardMutation = useMutation({
    mutationFn: (versionId: string) =>
      discardFlightPlanTemplateVersion(request, template.id, versionId),
    onSuccess: async () => {
      setConfirmAction(null);
      setSelectedVersionId(null);
      setFeedback('Đã hủy phiên bản đang chờ.');
      await invalidateTemplateVersionDraft(queryClient, template.id);
    },
    onError: (error: unknown) =>
      setFeedback(getFlightPlanTemplateErrorMessage(error, 'discard-version')),
  });
  const pendingVersion = versionsQuery.data?.find((version) => version.isPending);
  const isMutating = publishMutation.isPending || discardMutation.isPending;

  return (
    <section aria-labelledby="template-versions-heading" className="space-y-4 border-t pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" id="template-versions-heading">
            Phiên bản lộ trình
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Mỗi phiên bản là một snapshot. Kế hoạch đã tạo luôn giữ phiên bản đã dùng.
          </p>
        </div>
        <Button
          aria-describedby={
            pendingVersion === undefined ? undefined : 'template-version-create-disabled-reason'
          }
          disabled={pendingVersion !== undefined}
          onClick={() => {
            setFeedback(null);
            setCreateOpen(true);
          }}
        >
          <GitBranch aria-hidden="true" className="size-4" /> Tạo phiên bản
        </Button>
      </div>

      {pendingVersion === undefined ? null : (
        <p className="text-sm text-muted-foreground" id="template-version-create-disabled-reason">
          Hãy phát hành hoặc hủy phiên bản đang chờ trước khi tạo phiên bản mới.
        </p>
      )}

      {feedback === null ? null : (
        <p className="text-sm text-muted-foreground" role="status">
          {feedback}
        </p>
      )}
      {versionsQuery.isLoading ? <p role="status">Đang tải lịch sử phiên bản...</p> : null}
      {versionsQuery.isError ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-destructive" role="alert">
          <CircleAlert aria-hidden="true" className="size-4" />
          {getFlightPlanTemplateErrorMessage(versionsQuery.error, 'load-versions')}
          <Button onClick={() => void versionsQuery.refetch()} size="sm">
            <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
          </Button>
        </div>
      ) : null}

      {versionsQuery.data === undefined ? null : (
        <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <div className="space-y-2" role="list" aria-label="Lịch sử phiên bản">
            {versionsQuery.data.map((version) => (
              <div className="border p-3" key={version.id} role="listitem">
                <button
                  aria-current={previewVersionId === version.id ? 'true' : undefined}
                  className="w-full text-left text-sm font-medium hover:underline"
                  onClick={() => setSelectedVersionId(version.id)}
                  type="button"
                >
                  {versionLabel(version)}
                </button>
                <p className="mt-1 text-xs text-muted-foreground">
                  {version.waypointCount} điểm lộ trình · {version.poiCount} điểm nổi bật ·{' '}
                  {version.confirmedFlightCount} chuyến bay đã xác nhận
                </p>
                {!version.isPending ? null : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      onClick={() => setConfirmAction({ kind: 'publish', version })}
                      size="sm"
                    >
                      Phát hành
                    </Button>
                    <Button
                      onClick={() => setConfirmAction({ kind: 'discard', version })}
                      size="sm"
                    >
                      Hủy bản chờ
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div>
            {previewQuery.isLoading ? <p role="status">Đang tải bản xem trước...</p> : null}
            {previewQuery.isError ? (
              <p className="text-sm text-destructive" role="alert">
                {getFlightPlanTemplateErrorMessage(previewQuery.error, 'load')}
              </p>
            ) : null}
            {previewQuery.data === undefined ? null : (
              <div className="space-y-3">
                <h3 className="font-medium">
                  Bản xem trước phiên bản {previewQuery.data.versionNumber}
                </h3>
                <FlightPlanTemplatePoiEditor templateId={template.id} version={previewQuery.data} />
              </div>
            )}
          </div>
        </div>
      )}

      <Dialog
        onOpenChange={(open) => {
          if (createMutation.isPending) return;
          setCreateOpen(open);
          if (!open) setSourceFlightPlanId('');
        }}
        open={createOpen}
      >
        <DialogContent closeDisabled={createMutation.isPending}>
          <DialogHeader>
            <DialogTitle>Tạo phiên bản lộ trình</DialogTitle>
            <DialogDescription>
              Chọn một kế hoạch của bạn để chụp snapshot mới. Phiên bản hiện tại chưa thay đổi cho
              đến khi bạn phát hành.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <label className="text-sm font-medium" htmlFor="template-version-source-plan">
              Kế hoạch nguồn
            </label>
            <select
              className={fieldControlStyles()}
              disabled={sourcePlansQuery.isLoading || createMutation.isPending}
              id="template-version-source-plan"
              onChange={(event) => setSourceFlightPlanId(event.target.value)}
              value={sourceFlightPlanId}
            >
              <option value="">Chọn kế hoạch có lộ trình hoàn chỉnh</option>
              {eligiblePlans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
            {sourcePlansQuery.isError ? (
              <p className="text-sm text-destructive" role="alert">
                Không thể tải kế hoạch nguồn. Hãy đóng hộp thoại và thử lại.
              </p>
            ) : null}
            {!sourcePlansQuery.isLoading &&
            !sourcePlansQuery.isError &&
            eligiblePlans.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Bạn chưa có kế hoạch nào với lộ trình hoàn chỉnh.
              </p>
            ) : null}
            {createMutation.isError && feedback !== null ? (
              <p className="text-sm text-destructive" role="alert">
                {feedback}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button disabled={createMutation.isPending} onClick={() => setCreateOpen(false)}>
              Đóng
            </Button>
            <Button
              disabled={sourceFlightPlanId.length === 0}
              onClick={() => createMutation.mutate()}
              pending={createMutation.isPending}
              pendingLabel="Đang tạo..."
              variant="primary"
            >
              Tạo bản chờ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmAction === null ? null : (
        <ConfirmationDialog
          actionLabel={confirmAction.kind === 'publish' ? 'Phát hành phiên bản' : 'Hủy bản chờ'}
          description={
            confirmAction.kind === 'publish'
              ? template.status === 'PUBLISHED'
                ? 'Lộ trình và nội dung điểm nổi bật mới sẽ hiển thị ngay cho mọi người. Các kế hoạch đã tạo vẫn giữ snapshot phiên bản cũ.'
                : 'Phiên bản này sẽ trở thành snapshot hiện tại của mẫu. Mẫu và nội dung điểm nổi bật vẫn ở trạng thái nháp cho đến khi được công bố.'
              : 'Snapshot đang chờ sẽ bị xóa. Phiên bản hiện tại và các kế hoạch đã tạo không bị thay đổi.'
          }
          intent={confirmAction.kind === 'discard' ? 'destructive' : 'default'}
          onConfirm={() => {
            if (confirmAction.kind === 'publish') publishMutation.mutate(confirmAction.version.id);
            else discardMutation.mutate(confirmAction.version.id);
          }}
          onOpenChange={(open) => !open && setConfirmAction(null)}
          open
          pending={isMutating}
          pendingLabel="Đang xử lý..."
          title={
            confirmAction.kind === 'publish'
              ? `Phát hành phiên bản ${confirmAction.version.versionNumber}?`
              : `Hủy phiên bản ${confirmAction.version.versionNumber}?`
          }
        />
      )}
    </section>
  );
}
