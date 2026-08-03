import type { RefObject } from 'react';

import { FormErrorSummary } from './form-validation';

export function ValidationSummary({
  errors,
  summaryRef,
}: Readonly<{
  errors: readonly string[];
  summaryRef: RefObject<HTMLDivElement | null>;
}>) {
  return <FormErrorSummary errors={errors} summaryRef={summaryRef} />;
}
