'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@web/components/ui/button';
import { Textarea } from '@web/components/ui/form-controls';
import type { DroneModelInput } from '@web/features/admin/api/admin-api';
import {
  DRONE_MODEL_BULK_JSON_MAX_LENGTH,
  DRONE_MODEL_BULK_JSON_SAMPLE_TEXT,
  MAX_BULK_DRONE_MODEL_DRAFTS,
  parseDroneModelBulkJson,
} from '@web/features/admin/validation/drone-model-schema';

type BulkImportState =
  | Readonly<{ status: 'editing' }>
  | Readonly<{ details: readonly string[]; message: string; status: 'invalid' }>
  | Readonly<{ items: readonly DroneModelInput[]; status: 'valid' }>;

type SubmissionError = Readonly<{ details: readonly string[]; message: string }>;

export function AdminDroneModelBulkImport({
  onValidatedItemsChange,
  pending,
  submissionError,
}: Readonly<{
  onValidatedItemsChange(items: readonly DroneModelInput[] | null): void;
  pending: boolean;
  submissionError: SubmissionError | null;
}>) {
  const [rawJson, setRawJson] = useState('');
  const [state, setState] = useState<BulkImportState>({ status: 'editing' });
  const errorRef = useRef<HTMLDivElement>(null);
  const focusTextareaOnEditRef = useRef(false);
  const previewRef = useRef<HTMLHeadingElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (submissionError !== null) {
      errorRef.current?.focus();
      return;
    }
    if (state.status === 'invalid') errorRef.current?.focus();
    if (state.status === 'valid') previewRef.current?.focus();
    if (state.status === 'editing' && focusTextareaOnEditRef.current) {
      focusTextareaOnEditRef.current = false;
      textareaRef.current?.focus();
    }
  }, [state, submissionError]);

  function changeRawJson(value: string): void {
    setRawJson(value);
    setState({ status: 'editing' });
    onValidatedItemsChange(null);
  }

  function validateJson(): void {
    const result = parseDroneModelBulkJson(rawJson);
    if (!result.success) {
      setState({ details: result.details, message: result.message, status: 'invalid' });
      onValidatedItemsChange(null);
      return;
    }
    setState({ items: result.data, status: 'valid' });
    onValidatedItemsChange(result.data);
  }

  if (state.status === 'valid') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold outline-none" ref={previewRef} tabIndex={-1}>
            Đã kiểm tra {state.items.length} mẫu drone
          </h2>
          <p className="mt-1 text-sm text-muted-foreground" role="status">
            {state.items.length} hợp lệ · 0 lỗi. Dữ liệu sẽ được kiểm tra lại khi tạo bản nháp.
          </p>
        </div>
        {submissionError === null ? null : (
          <div
            className="border-l-2 border-destructive bg-destructive/5 px-3 py-2 text-sm outline-none"
            ref={errorRef}
            role="alert"
            tabIndex={-1}
          >
            <p className="font-medium">{submissionError.message}</p>
            {submissionError.details.length === 0 ? null : (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {submissionError.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            )}
            <p className="mt-2">Không có bản nháp nào được tạo.</p>
          </div>
        )}
        <div className="space-y-3 md:hidden" data-testid="bulk-drone-model-preview-mobile">
          {state.items.map((item, index) => (
            <article
              className="border-y py-3"
              key={`${item.manufacturer}-${item.modelName}-${item.version}`}
            >
              <p className="text-xs font-medium text-muted-foreground">Mẫu số {index + 1}</p>
              <h3 className="font-medium">
                {item.manufacturer} {item.modelName} · v{item.version}
              </h3>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-muted-foreground">Khối lượng</dt>
                  <dd>{item.weightKg} kg</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Thời gian bay</dt>
                  <dd>{item.nominalFlightMinutes} phút</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Tốc độ hành trình</dt>
                  <dd>{item.cruiseSpeedMps} m/s</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Tốc độ tối đa</dt>
                  <dd>{item.maxSpeedMps} m/s</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
        <div className="hidden md:block" data-testid="bulk-drone-model-preview-table">
          <table className="w-full table-fixed border-collapse text-left text-sm">
            <caption className="sr-only">Danh sách mẫu drone đã kiểm tra</caption>
            <thead className="border-y bg-muted/50">
              <tr>
                <th className="w-12 p-3">STT</th>
                <th className="p-3">Mẫu</th>
                <th className="w-20 p-3">Phiên bản</th>
                <th className="w-28 p-3">Khối lượng</th>
                <th className="w-36 p-3">Tốc độ</th>
                <th className="w-28 p-3">Thời gian</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item, index) => (
                <tr
                  className="border-b"
                  key={`${item.manufacturer}-${item.modelName}-${item.version}`}
                >
                  <td className="p-3">{index + 1}</td>
                  <td className="break-words p-3">
                    <p className="font-medium">{item.manufacturer}</p>
                    <p className="text-muted-foreground">{item.modelName}</p>
                  </td>
                  <td className="p-3">v{item.version}</td>
                  <td className="p-3">{item.weightKg} kg</td>
                  <td className="p-3">
                    {item.cruiseSpeedMps} / {item.maxSpeedMps} m/s
                  </td>
                  <td className="p-3">{item.nominalFlightMinutes} phút</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button
          disabled={pending}
          onClick={() => {
            focusTextareaOnEditRef.current = true;
            setState({ status: 'editing' });
            onValidatedItemsChange(null);
          }}
          type="button"
        >
          Chỉnh sửa JSON
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" id="drone-model-bulk-json-help">
        Dán một mảng JSON, trong đó mỗi phần tử là một mẫu drone. Bạn có thể kiểm tra danh sách
        trước khi tạo bản nháp. Tối đa {MAX_BULK_DRONE_MODEL_DRAFTS} mẫu mỗi lần.
      </p>
      <div>
        <label className="text-sm font-medium" htmlFor="drone-model-bulk-json">
          Danh sách mẫu drone dạng JSON
        </label>
        <Textarea
          aria-describedby={
            state.status === 'invalid'
              ? 'drone-model-bulk-json-help drone-model-bulk-json-error'
              : 'drone-model-bulk-json-help'
          }
          aria-invalid={state.status === 'invalid' ? true : undefined}
          className="mt-1 min-h-72 max-w-full resize-y font-mono text-xs"
          disabled={pending}
          id="drone-model-bulk-json"
          maxLength={DRONE_MODEL_BULK_JSON_MAX_LENGTH}
          onChange={(event) => changeRawJson(event.target.value)}
          placeholder={DRONE_MODEL_BULK_JSON_SAMPLE_TEXT}
          ref={textareaRef}
          spellCheck={false}
          value={rawJson}
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Tối đa 64 KB. Dữ liệu chỉ được xử lý trong trình duyệt cho đến khi bạn xác nhận tạo.
        </p>
      </div>
      {state.status !== 'invalid' ? null : (
        <div
          className="border-l-2 border-destructive bg-destructive/5 px-3 py-2 text-sm outline-none"
          id="drone-model-bulk-json-error"
          ref={errorRef}
          role="alert"
          tabIndex={-1}
        >
          <p className="font-medium">{state.message}</p>
          {state.details.length === 0 ? null : (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {state.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <Button
          disabled={pending}
          onClick={() => changeRawJson(DRONE_MODEL_BULK_JSON_SAMPLE_TEXT)}
          type="button"
        >
          Dùng JSON mẫu
        </Button>
        <Button disabled={pending} onClick={validateJson} type="button" variant="primary">
          Kiểm tra dữ liệu
        </Button>
      </div>
    </div>
  );
}
