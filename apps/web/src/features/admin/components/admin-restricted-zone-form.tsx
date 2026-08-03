'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import type {
  AdminRestrictedZone,
  RestrictedZoneGeometry,
  RestrictedZoneInput,
  RestrictedZonePreview,
} from '@web/features/admin/api/admin-api';
import { getAdminErrorMessage, getAdminFieldError } from '@web/features/admin/api/admin-api';
import {
  buttonClass,
  inputClass,
  primaryButtonClass,
} from '@web/features/admin/components/admin-ui';
import { RestrictedZoneMapEditor } from '@web/features/admin/components/restricted-zone-map-editor';
import { getValidationIssueMessage } from '@web/content/vi/domain-messages';
import { formatUiNumber } from '@web/lib/date-time';
import {
  FormErrorSummary,
  FormField,
  FormLevelError,
  type FormValidationIssue,
} from '@web/components/shared/form-validation';

const schema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nhập tên khu vực.')
      .max(160, 'Tên khu vực không được dài quá 160 ký tự.'),
    code: z
      .string()
      .trim()
      .min(1, 'Nhập mã khu vực.')
      .max(160, 'Mã khu vực không được dài quá 160 ký tự.'),
    version: z.coerce
      .number({ error: 'Phiên bản phải là một số.' })
      .int('Phiên bản phải là số nguyên.')
      .positive('Phiên bản phải lớn hơn 0.')
      .max(1_000_000, 'Phiên bản không được lớn hơn 1.000.000.'),
    description: z.string().trim().max(10_000, 'Mô tả không được dài quá 10.000 ký tự.'),
    restrictionType: z.enum(['PROHIBITED', 'WARNING'], {
      error: 'Chọn loại hạn chế được hỗ trợ.',
    }),
    severity: z.enum(['INFO', 'WARNING', 'CRITICAL'], {
      error: 'Chọn mức độ được hỗ trợ.',
    }),
    source: z
      .string()
      .trim()
      .min(1, 'Nhập nguồn dữ liệu.')
      .max(160, 'Nguồn dữ liệu không được dài quá 160 ký tự.'),
    sourceReference: z.union(
      [z.literal(''), z.url('Nhập URL tham chiếu đầy đủ, ví dụ https://example.com/source.')],
      { error: 'Nhập URL tham chiếu đầy đủ, ví dụ https://example.com/source.' },
    ),
    effectiveFrom: z
      .string()
      .min(1, 'Nhập thời điểm bắt đầu hiệu lực.')
      .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Nhập ngày giờ hợp lệ.'),
    effectiveTo: z
      .string()
      .refine(
        (value) => value.length === 0 || !Number.isNaN(new Date(value).getTime()),
        'Nhập ngày giờ hợp lệ.',
      ),
    altitudeFloorM: z.union(
      [
        z.literal(''),
        z.coerce
          .number({ error: 'Độ cao sàn phải là một số.' })
          .finite('Độ cao sàn phải là một số hữu hạn.')
          .min(-1_000, 'Độ cao sàn không được thấp hơn -1.000 mét.')
          .max(100_000, 'Độ cao sàn không được cao hơn 100.000 mét.'),
      ],
      { error: 'Độ cao sàn phải là một số từ -1.000 đến 100.000 mét.' },
    ),
    altitudeCeilingM: z.union(
      [
        z.literal(''),
        z.coerce
          .number({ error: 'Độ cao trần phải là một số.' })
          .finite('Độ cao trần phải là một số hữu hạn.')
          .min(-1_000, 'Độ cao trần không được thấp hơn -1.000 mét.')
          .max(100_000, 'Độ cao trần không được cao hơn 100.000 mét.'),
      ],
      { error: 'Độ cao trần phải là một số từ -1.000 đến 100.000 mét.' },
    ),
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
  serverError,
  submit,
  workspace = false,
}: Readonly<{
  cancel?(): void;
  model?: AdminRestrictedZone;
  onDirtyChange?(dirty: boolean): void;
  pending: boolean;
  preview(input: RestrictedZoneInput): Promise<RestrictedZonePreview>;
  serverError?: unknown;
  submit(input: RestrictedZoneInput): void;
  workspace?: boolean;
}>) {
  const [geometry, setGeometry] = useState<RestrictedZoneGeometry | null>(model?.geometry ?? null);
  const [initialGeometryFingerprint] = useState(() => JSON.stringify(model?.geometry ?? null));
  const [clientGeometryValid, setClientGeometryValid] = useState(model?.geometry !== undefined);
  const [previewFingerprint, setPreviewFingerprint] = useState<string | null>(null);
  const validationSummaryRef = useRef<HTMLDivElement>(null);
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
    const fieldError = getAdminFieldError(serverError, 'restricted-zone');
    if (fieldError !== null) {
      form.setError('version', { message: fieldError.message, type: 'server' });
    }
  }, [form, serverError]);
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
  const validationIssues: readonly FormValidationIssue[] = [
    ['name', 'Tên khu vực', 'restricted-zone-name'],
    ['code', 'Mã khu vực', 'restricted-zone-code'],
    ['version', 'Phiên bản', 'restricted-zone-version'],
    ['source', 'Nguồn dữ liệu', 'restricted-zone-source'],
    ['effectiveFrom', 'Có hiệu lực từ', 'restricted-zone-effective-from'],
    ['effectiveTo', 'Có hiệu lực đến', 'restricted-zone-effective-to'],
    ['altitudeFloorM', 'Độ cao sàn', 'restricted-zone-altitude-floor'],
    ['altitudeCeilingM', 'Độ cao trần', 'restricted-zone-altitude-ceiling'],
    ['sourceReference', 'URL tham chiếu nguồn', 'restricted-zone-source-reference'],
    ['description', 'Mô tả', 'restricted-zone-description'],
  ].flatMap(([field, itemLabel, targetId]) => {
    const message = form.formState.errors[field as keyof Values]?.message;
    return typeof message === 'string'
      ? [{ id: `restricted-zone-${field}`, itemLabel, message, targetId }]
      : [];
  });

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
              {form.formState.isSubmitted ? (
                <FormErrorSummary errors={validationIssues} summaryRef={validationSummaryRef} />
              ) : null}
              <FormField
                id="restricted-zone-name"
                error={form.formState.errors.name?.message}
                label="Tên"
              >
                <input className={inputClass} {...form.register('name')} />
              </FormField>
              <FormField
                id="restricted-zone-code"
                error={form.formState.errors.code?.message}
                label="Mã / định danh"
              >
                <input
                  className={inputClass}
                  disabled={identityLocked}
                  {...form.register('code')}
                />
              </FormField>
              <FormField
                id="restricted-zone-version"
                error={form.formState.errors.version?.message}
                label="Phiên bản"
              >
                <input
                  className={inputClass}
                  disabled={identityLocked}
                  min="1"
                  type="number"
                  {...form.register('version', { valueAsNumber: true })}
                />
              </FormField>
              <FormField
                id="restricted-zone-source"
                error={form.formState.errors.source?.message}
                label="Nguồn"
              >
                <input
                  className={inputClass}
                  disabled={identityLocked}
                  {...form.register('source')}
                />
              </FormField>
              <FormField id="restricted-zone-type" label="Loại hạn chế">
                <select className={inputClass} {...form.register('restrictionType')}>
                  <option value="PROHIBITED">Cấm bay</option>
                  <option value="WARNING">Cảnh báo</option>
                </select>
              </FormField>
              <FormField id="restricted-zone-severity" label="Mức độ">
                <select className={inputClass} {...form.register('severity')}>
                  <option value="CRITICAL">Nghiêm trọng</option>
                  <option value="WARNING">Cảnh báo</option>
                  <option value="INFO">Thông tin</option>
                </select>
              </FormField>
              <FormField
                id="restricted-zone-effective-from"
                error={form.formState.errors.effectiveFrom?.message}
                label="Có hiệu lực từ (giờ địa phương)"
              >
                <input
                  className={inputClass}
                  type="datetime-local"
                  {...form.register('effectiveFrom')}
                />
              </FormField>
              <FormField
                id="restricted-zone-effective-to"
                error={form.formState.errors.effectiveTo?.message}
                label="Có hiệu lực đến (giờ địa phương, không bắt buộc)"
              >
                <input
                  className={inputClass}
                  type="datetime-local"
                  {...form.register('effectiveTo')}
                />
              </FormField>
              <FormField
                id="restricted-zone-altitude-floor"
                error={form.formState.errors.altitudeFloorM?.message}
                label="Độ cao sàn (mét, không bắt buộc)"
              >
                <input
                  className={inputClass}
                  step="any"
                  type="number"
                  {...form.register('altitudeFloorM')}
                />
              </FormField>
              <FormField
                id="restricted-zone-altitude-ceiling"
                error={form.formState.errors.altitudeCeilingM?.message}
                label="Độ cao trần (mét, không bắt buộc)"
              >
                <input
                  className={inputClass}
                  step="any"
                  type="number"
                  {...form.register('altitudeCeilingM')}
                />
              </FormField>
              <FormField
                id="restricted-zone-source-reference"
                error={form.formState.errors.sourceReference?.message}
                label="URL tham chiếu nguồn (không bắt buộc)"
              >
                <input className={inputClass} type="url" {...form.register('sourceReference')} />
              </FormField>
              <FormField
                id="restricted-zone-description"
                error={form.formState.errors.description?.message}
                label="Mô tả"
              >
                <textarea
                  className={`${inputClass} h-auto min-h-24 py-2.5`}
                  {...form.register('description')}
                />
              </FormField>
            </div>
            {previewMutation.isError ? (
              <p className="mt-4 text-sm text-destructive" role="alert">
                {getAdminErrorMessage(previewMutation.error)}
              </p>
            ) : null}
            {form.formState.errors.root ? (
              <div className="mt-4">
                <FormLevelError>{form.formState.errors.root.message}</FormLevelError>
              </div>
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
          {previewMutation.isPending ? 'Đang kiểm tra...' : 'Xem trước và kiểm tra'}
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
          {getValidationIssueMessage(entry.code)}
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
