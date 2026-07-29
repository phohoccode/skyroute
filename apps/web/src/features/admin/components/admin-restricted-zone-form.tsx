'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import type {
  AdminRestrictedZone,
  RestrictedZoneGeometry,
  RestrictedZoneInput,
  RestrictedZonePreview,
} from '@web/features/admin/api/admin-api';
import { getAdminErrorMessage } from '@web/features/admin/api/admin-api';
import {
  buttonClass,
  inputClass,
  primaryButtonClass,
} from '@web/features/admin/components/admin-ui';
import { RestrictedZoneMapEditor } from '@web/features/admin/components/restricted-zone-map-editor';
import { getValidationIssueMessage } from '@web/content/vi/domain-messages';
import { formatUiNumber } from '@web/lib/date-time';

const schema = z
  .object({
    name: z.string().trim().min(1, 'Vui lòng nhập tên.').max(160),
    code: z.string().trim().min(1, 'Vui lòng nhập mã.').max(160),
    version: z.coerce.number().int().positive(),
    description: z.string().trim().max(10_000),
    restrictionType: z.enum(['PROHIBITED', 'WARNING']),
    severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
    source: z.string().trim().min(1, 'Vui lòng nhập nguồn.').max(160),
    sourceReference: z.union([z.literal(''), z.url()]),
    effectiveFrom: z.string().min(1, 'Vui lòng nhập thời điểm bắt đầu hiệu lực.'),
    effectiveTo: z.string(),
    altitudeFloorM: z.union([z.literal(''), z.coerce.number().finite().min(-1000).max(100000)]),
    altitudeCeilingM: z.union([z.literal(''), z.coerce.number().finite().min(-1000).max(100000)]),
  })
  .refine(
    (value) =>
      value.effectiveTo === '' || new Date(value.effectiveTo) > new Date(value.effectiveFrom),
    { message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.', path: ['effectiveTo'] },
  )
  .refine(
    (value) =>
      value.altitudeFloorM === '' ||
      value.altitudeCeilingM === '' ||
      value.altitudeFloorM <= value.altitudeCeilingM,
    { message: 'Độ cao trần phải lớn hơn hoặc bằng độ cao sàn.', path: ['altitudeCeilingM'] },
  );

type Values = z.input<typeof schema>;

function localDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function toInput(
  values: z.output<typeof schema>,
  geometry: RestrictedZoneGeometry,
): RestrictedZoneInput {
  return {
    name: values.name,
    code: values.code,
    version: values.version,
    description: values.description || null,
    restrictionType: values.restrictionType,
    severity: values.severity,
    source: values.source,
    sourceReference: values.sourceReference || null,
    effectiveFrom: new Date(values.effectiveFrom).toISOString(),
    effectiveTo: values.effectiveTo ? new Date(values.effectiveTo).toISOString() : null,
    altitudeFloorM: values.altitudeFloorM === '' ? null : values.altitudeFloorM,
    altitudeCeilingM: values.altitudeCeilingM === '' ? null : values.altitudeCeilingM,
    geometry,
  };
}

export function AdminRestrictedZoneForm({
  cancel,
  model,
  onDirtyChange,
  pending,
  preview,
  submit,
  workspace = false,
}: Readonly<{
  cancel?(): void;
  model?: AdminRestrictedZone;
  onDirtyChange?(dirty: boolean): void;
  pending: boolean;
  preview(input: RestrictedZoneInput): Promise<RestrictedZonePreview>;
  submit(input: RestrictedZoneInput): void;
  workspace?: boolean;
}>) {
  const [geometry, setGeometry] = useState<RestrictedZoneGeometry | null>(model?.geometry ?? null);
  const [initialGeometryFingerprint] = useState(() => JSON.stringify(model?.geometry ?? null));
  const [clientGeometryValid, setClientGeometryValid] = useState(model?.geometry !== undefined);
  const [previewFingerprint, setPreviewFingerprint] = useState<string | null>(null);
  const form = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: model?.name ?? '',
      code: model?.code ?? '',
      version: model?.version ?? 1,
      description: model?.description ?? '',
      restrictionType: model?.restrictionType ?? 'PROHIBITED',
      severity: model?.severity ?? 'CRITICAL',
      source: model?.source ?? 'Quản trị SkyRoute',
      sourceReference: model?.sourceReference ?? '',
      effectiveFrom: localDate(model?.effectiveFrom ?? new Date().toISOString()),
      effectiveTo: localDate(model?.effectiveTo),
      altitudeFloorM: model?.altitudeFloorM ?? '',
      altitudeCeilingM: model?.altitudeCeilingM ?? '',
    },
  });
  const values = useWatch({ control: form.control });
  const fingerprint = useMemo(() => JSON.stringify({ values, geometry }), [geometry, values]);
  const dirty = form.formState.isDirty || JSON.stringify(geometry) !== initialGeometryFingerprint;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [dirty]);
  const previewMutation = useMutation({
    mutationFn: preview,
    onSuccess: () => setPreviewFingerprint(fingerprint),
  });
  const resolveInput = form.handleSubmit((parsed) => {
    if (geometry === null || !clientGeometryValid) {
      form.setError('root', { message: 'Hãy sửa các lỗi hình học trước khi xem trước.' });
      return;
    }
    previewMutation.mutate(toInput(parsed, geometry));
  });
  const save = form.handleSubmit((parsed) => {
    if (geometry === null || !clientGeometryValid) {
      form.setError('root', { message: 'Hãy sửa các lỗi hình học trước khi lưu.' });
      return;
    }
    if (previewFingerprint !== fingerprint || !previewMutation.data?.valid) {
      form.setError('root', { message: 'Hãy xem trước biểu mẫu hiện tại trước khi lưu.' });
      return;
    }
    submit(toInput(parsed, geometry));
  });
  const identityLocked = model !== undefined;
  const previewResult = previewMutation.data;

  return (
    <form
      className={workspace ? 'flex h-full min-h-0 flex-col' : 'space-y-5'}
      noValidate
      onSubmit={save}
    >
      <RestrictedZoneMapEditor
        detailsPanel={
          <div>
            <h3 className="font-semibold">Thông tin khu vực</h3>
            <div className="mt-4 grid gap-4">
              <Field error={form.formState.errors.name?.message} label="Tên">
                <input className={inputClass} {...form.register('name')} />
              </Field>
              <Field error={form.formState.errors.code?.message} label="Mã / định danh">
                <input
                  className={inputClass}
                  disabled={identityLocked}
                  {...form.register('code')}
                />
              </Field>
              <Field error={form.formState.errors.version?.message} label="Phiên bản">
                <input
                  className={inputClass}
                  disabled={identityLocked}
                  min="1"
                  type="number"
                  {...form.register('version')}
                />
              </Field>
              <Field error={form.formState.errors.source?.message} label="Nguồn">
                <input
                  className={inputClass}
                  disabled={identityLocked}
                  {...form.register('source')}
                />
              </Field>
              <Field label="Loại hạn chế">
                <select className={inputClass} {...form.register('restrictionType')}>
                  <option value="PROHIBITED">Cấm bay</option>
                  <option value="WARNING">Cảnh báo</option>
                </select>
              </Field>
              <Field label="Mức độ">
                <select className={inputClass} {...form.register('severity')}>
                  <option value="CRITICAL">Nghiêm trọng</option>
                  <option value="WARNING">Cảnh báo</option>
                  <option value="INFO">Thông tin</option>
                </select>
              </Field>
              <Field
                error={form.formState.errors.effectiveFrom?.message}
                label="Có hiệu lực từ (giờ địa phương)"
              >
                <input
                  className={inputClass}
                  type="datetime-local"
                  {...form.register('effectiveFrom')}
                />
              </Field>
              <Field
                error={form.formState.errors.effectiveTo?.message}
                label="Có hiệu lực đến (giờ địa phương, không bắt buộc)"
              >
                <input
                  className={inputClass}
                  type="datetime-local"
                  {...form.register('effectiveTo')}
                />
              </Field>
              <Field label="Độ cao sàn (mét, không bắt buộc)">
                <input
                  className={inputClass}
                  step="any"
                  type="number"
                  {...form.register('altitudeFloorM')}
                />
              </Field>
              <Field
                error={form.formState.errors.altitudeCeilingM?.message}
                label="Độ cao trần (mét, không bắt buộc)"
              >
                <input
                  className={inputClass}
                  step="any"
                  type="number"
                  {...form.register('altitudeCeilingM')}
                />
              </Field>
              <Field
                error={form.formState.errors.sourceReference?.message}
                label="URL tham chiếu nguồn (không bắt buộc)"
              >
                <input className={inputClass} type="url" {...form.register('sourceReference')} />
              </Field>
              <Field label="Mô tả">
                <textarea
                  className="min-h-24 w-full rounded-md border bg-background p-3 text-sm"
                  {...form.register('description')}
                />
              </Field>
            </div>
            {previewMutation.isError ? (
              <p className="mt-4 text-sm text-destructive" role="alert">
                {getAdminErrorMessage(previewMutation.error)}
              </p>
            ) : null}
            {form.formState.errors.root ? (
              <p className="mt-4 text-sm text-destructive" role="alert">
                {form.formState.errors.root.message}
              </p>
            ) : null}
            {previewResult ? <PreviewPanel preview={previewResult} /> : null}
          </div>
        }
        geometry={geometry}
        onChange={(next) => {
          setGeometry(next);
          setPreviewFingerprint(null);
          form.clearErrors('root');
        }}
        onValidationChange={setClientGeometryValid}
        workspace={workspace}
      />
      <footer className="shrink-0 border-t bg-background px-4 py-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {cancel ? (
          <button className={buttonClass} disabled={pending} onClick={cancel} type="button">
            Hủy
          </button>
        ) : null}
        <button
          className={buttonClass}
          disabled={pending || previewMutation.isPending || !clientGeometryValid}
          onClick={() => void resolveInput()}
          type="button"
        >
          {previewMutation.isPending ? 'Đang xác thực...' : 'Xem trước và xác thực'}
        </button>
        <button
          className={primaryButtonClass}
          disabled={
            pending ||
            !clientGeometryValid ||
            previewFingerprint !== fingerprint ||
            !previewResult?.valid
          }
          type="submit"
        >
          {pending ? 'Đang lưu...' : model ? 'Lưu bản nháp' : 'Tạo bản nháp'}
        </button>
      </footer>
    </form>
  );
}

function Field({
  children,
  error,
  label,
}: Readonly<{ children: ReactNode; error?: string; label: string }>) {
  const generatedId = useId();
  const fieldId = `restricted-zone-${generatedId.replaceAll(':', '')}`;
  const errorId = `${fieldId}-error`;
  const control = isValidElement<{
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
    id?: string;
  }>(children)
    ? cloneElement(children, {
        'aria-describedby': error === undefined ? undefined : errorId,
        'aria-invalid': error === undefined ? undefined : true,
        id: fieldId,
      })
    : children;
  return (
    <div className="text-sm font-medium">
      <label htmlFor={fieldId}>{label}</label>
      <span className="mt-1 block">{control}</span>
      {error ? (
        <span className="mt-1 block text-xs text-destructive" id={errorId}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function PreviewPanel({ preview }: Readonly<{ preview: RestrictedZonePreview }>) {
  const summary = preview.summary;
  return (
    <section aria-live="polite" className="border-y py-4">
      <div className="flex items-center gap-2 font-medium">
        {preview.valid ? (
          <CheckCircle2 aria-hidden="true" className="size-4 text-emerald-700" />
        ) : (
          <AlertTriangle aria-hidden="true" className="size-4 text-destructive" />
        )}
        {preview.valid ? 'Hình học hợp lệ' : 'Hình học có lỗi chặn'}
      </div>
      {summary ? (
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Đa giác / vòng / đỉnh</dt>
            <dd>
              {summary.polygonCount} / {summary.ringCount} / {summary.vertexCount}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Diện tích ước tính</dt>
            <dd>{formatUiNumber(summary.areaSquareMeters)} m²</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Hộp giới hạn</dt>
            <dd>{summary.bbox.join(', ')}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Hash hình học</dt>
            <dd className="font-mono">{summary.geometryHash.slice(0, 16)}...</dd>
          </div>
        </dl>
      ) : null}
      {[...preview.errors, ...preview.warnings].map((entry) => (
        <p className="mt-2 text-sm" key={`${entry.code}-${entry.path}`}>
          {entry.code}: {getValidationIssueMessage(entry.code)}
        </p>
      ))}
      {preview.overlaps?.intersections.length ? (
        <p className="mt-2 text-sm">
          <AlertTriangle aria-hidden="true" className="mr-1 inline size-4" />
          Giao cắt {preview.overlaps.intersections.length} khu vực đang hoạt động. Bản trùng khớp
          hoàn toàn sẽ chặn nhập; các phần chồng lấn khác là cảnh báo.
        </p>
      ) : null}
    </section>
  );
}
