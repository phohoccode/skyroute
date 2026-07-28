'use client';

import { AlertCircle } from 'lucide-react';
import type { RefObject } from 'react';

export function ValidationSummary({
  errors,
  summaryRef,
}: Readonly<{
  errors: readonly string[];
  summaryRef: RefObject<HTMLDivElement | null>;
}>) {
  if (errors.length === 0) return null;
  return (
    <div
      className="motion-feedback-enter border border-destructive p-4 text-sm"
      ref={summaryRef}
      role="alert"
      tabIndex={-1}
    >
      <p className="flex items-center gap-2 font-semibold">
        <AlertCircle aria-hidden="true" className="size-4" />
        Vui lòng kiểm tra các mục sau trước khi tiếp tục:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
    </div>
  );
}
