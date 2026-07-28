'use client';

import { AlertCircle } from 'lucide-react';
import { useEffect, type RefObject } from 'react';

const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function useModalFocus(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  initialFocusRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const container = containerRef.current;
    const focusable = (): HTMLElement[] =>
      container === null
        ? []
        : Array.from(container.querySelectorAll<HTMLElement>(focusableSelector)).filter(
            (element) =>
              !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true',
          );

    (initialFocusRef?.current ?? focusable()[0])?.focus();
    const trapFocus = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return;
      const elements = focusable();
      if (elements.length === 0) {
        event.preventDefault();
        container?.focus();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', trapFocus);
    return () => {
      document.removeEventListener('keydown', trapFocus);
      previousFocus?.focus({ preventScroll: true });
    };
  }, [containerRef, initialFocusRef, open]);
}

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
