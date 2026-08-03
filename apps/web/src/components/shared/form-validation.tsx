'use client';

import { AlertCircle } from 'lucide-react';
import { cloneElement, isValidElement, useId } from 'react';
import type { ReactNode, RefObject } from 'react';

import { cn } from '@web/lib/utils';

export type FormValidationIssue = Readonly<{
  id: string;
  message: string;
  itemLabel?: string;
  section?: string;
  targetId?: string;
}>;

type ValidationSummaryItem = FormValidationIssue | string;

function normalizeIssues(errors: readonly ValidationSummaryItem[]): readonly FormValidationIssue[] {
  const seen = new Set<string>();

  return errors.flatMap((error, index) => {
    const issue = typeof error === 'string' ? { id: `validation-${index}`, message: error } : error;
    const key = `${issue.targetId ?? ''}\u0000${issue.section ?? ''}\u0000${
      issue.itemLabel ?? ''
    }\u0000${issue.message}`;

    if (seen.has(key)) return [];
    seen.add(key);
    return [issue];
  });
}

function issueLabel(issue: FormValidationIssue): string {
  return [issue.section, issue.itemLabel, issue.message].filter(Boolean).join(' - ');
}

function focusTarget(targetId: string): void {
  const target = document.getElementById(targetId);
  if (!(target instanceof HTMLElement)) return;

  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'center', behavior: 'auto' });
  }
  target.focus({ preventScroll: true });
}

export function FormErrorSummary({
  errors,
  summaryRef,
  title = 'Hãy kiểm tra các mục sau:',
}: Readonly<{
  errors: readonly ValidationSummaryItem[];
  summaryRef?: RefObject<HTMLDivElement | null>;
  title?: string;
}>) {
  const headingId = useId();
  const issues = normalizeIssues(errors);

  if (issues.length === 0) return null;

  return (
    <div
      aria-labelledby={headingId}
      className="motion-feedback-enter border border-destructive p-4 text-sm"
      ref={summaryRef}
      role="alert"
      tabIndex={-1}
    >
      <h2 className="flex items-center gap-2 font-semibold" id={headingId}>
        <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
        {title}
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {issues.map((issue) => (
          <li key={issue.id}>
            {issue.targetId === undefined ? (
              issueLabel(issue)
            ) : (
              <button
                className="text-left underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => focusTarget(issue.targetId as string)}
                type="button"
              >
                {issueLabel(issue)}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FieldErrorMessage({
  className,
  id,
  message,
}: Readonly<{ className?: string; id: string; message?: string }>) {
  if (message === undefined) return null;

  return (
    <p
      className={cn('motion-feedback-enter text-sm leading-5 text-destructive', className)}
      id={id}
      role="alert"
    >
      {message}
    </p>
  );
}

export function FormLevelError({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div
      className="motion-feedback-enter flex gap-2 border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm leading-5 text-destructive"
      role="alert"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function FormField({
  children,
  className,
  description,
  error,
  id,
  label,
}: Readonly<{
  children: ReactNode;
  className?: string;
  description?: ReactNode;
  error?: string;
  id?: string;
  label: ReactNode;
}>) {
  const generatedId = useId().replaceAll(':', '');
  const fieldId = id ?? `form-field-${generatedId}`;
  const descriptionId = `${fieldId}-description`;
  const errorId = `${fieldId}-error`;
  const control = isValidElement<{
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
    id?: string;
  }>(children)
    ? cloneElement(children, {
        'aria-describedby':
          [
            children.props['aria-describedby'],
            description === undefined ? undefined : descriptionId,
            error === undefined ? undefined : errorId,
          ]
            .filter(Boolean)
            .join(' ') || undefined,
        'aria-invalid': error === undefined ? undefined : true,
        id: children.props.id ?? fieldId,
      })
    : children;

  return (
    <div className={cn('space-y-1.5', className)}>
      <label className="block text-sm font-medium" htmlFor={fieldId}>
        {label}
      </label>
      {control}
      {description === undefined ? null : (
        <div className="text-sm leading-5 text-muted-foreground" id={descriptionId}>
          {description}
        </div>
      )}
      <FieldErrorMessage id={errorId} message={error} />
    </div>
  );
}

export function collectFormErrorMessages(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Readonly<Record<string, unknown>>;
  if (typeof record.message === 'string') return [record.message];
  return Object.values(record).flatMap(collectFormErrorMessages);
}

export function focusFirstInvalidField(container: ParentNode): boolean {
  const field = container.querySelector<HTMLElement>(
    '[aria-invalid="true"]:not([disabled]), [data-invalid="true"]:not([disabled])',
  );
  if (field === null) return false;

  if (typeof field.scrollIntoView === 'function') {
    field.scrollIntoView({ block: 'center', behavior: 'auto' });
  }
  field.focus({ preventScroll: true });
  return true;
}
