'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Flag } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FieldErrorMessage, FormLevelError } from '@web/components/shared/form-validation';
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
import { fieldControlStyles, Textarea } from '@web/components/ui/form-controls';
import { useAuth } from '@web/features/auth/hooks/use-auth';

import {
  reportFlightPlanTemplate,
  reportFlightPlanTemplateReview,
} from '../api/flight-plan-template-api';
import { getFlightPlanTemplateErrorMessage } from '../errors/flight-plan-template-error-messages';
import type { FlightPlanTemplateReportReason } from '../types';

const templateReasons = [
  ['SPAM', 'Nội dung rác'],
  ['MISLEADING_INFORMATION', 'Thông tin giả mạo hoặc gây hiểu lầm'],
  ['PRIVACY', 'Quyền riêng tư'],
  ['INTELLECTUAL_PROPERTY', 'Quyền sở hữu trí tuệ'],
  ['INAPPROPRIATE_CONTENT', 'Nội dung không phù hợp'],
  ['SAFETY_OR_LEGAL_MISREPRESENTATION', 'Tuyên bố an toàn hoặc pháp lý sai lệch'],
  ['OTHER', 'Lý do khác'],
] as const;

const reviewReasons = [
  ['SPAM', 'Nội dung rác'],
  ['HARASSMENT_OR_ABUSE', 'Quấy rối hoặc lạm dụng'],
  ['PERSONAL_INFORMATION', 'Thông tin cá nhân'],
  ['OFF_TOPIC', 'Không liên quan'],
  ['INAPPROPRIATE_CONTENT', 'Nội dung không phù hợp'],
  ['SAFETY_OR_LEGAL_MISREPRESENTATION', 'Tuyên bố an toàn hoặc pháp lý sai lệch'],
  ['OTHER', 'Lý do khác'],
] as const;

const schema = z
  .object({
    details: z.string().trim().max(1000, 'Tối đa 1000 ký tự.'),
    reason: z.string().min(1, 'Chọn một lý do.'),
  })
  .superRefine((value, context) => {
    if (value.reason === 'OTHER' && value.details.length === 0) {
      context.addIssue({ code: 'custom', message: 'Hãy mô tả lý do.', path: ['details'] });
    }
  });

type Values = z.output<typeof schema>;

export function FlightPlanTemplateReportDialog({
  reviewId,
  templateId,
}: Readonly<{ reviewId?: string; templateId: string }>) {
  const { request } = useAuth();
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const formId = `report-${reviewId ?? templateId}`;
  const form = useForm<Values>({
    defaultValues: { details: '', reason: '' },
    resolver: zodResolver(schema),
  });
  const mutation = useMutation({
    mutationFn: (values: Values) => {
      const input = {
        details: values.details.length === 0 ? null : values.details,
        reason: values.reason as FlightPlanTemplateReportReason,
      };
      return reviewId === undefined
        ? reportFlightPlanTemplate(request, templateId, input)
        : reportFlightPlanTemplateReview(request, templateId, reviewId, input);
    },
    onSuccess: () => setSubmitted(true),
    onError: (error: unknown) =>
      form.setError('root', { message: getFlightPlanTemplateErrorMessage(error, 'report') }),
  });
  const reasons = reviewId === undefined ? templateReasons : reviewReasons;
  const close = () => {
    if (mutation.isPending) return;
    setOpen(false);
    setSubmitted(false);
    form.reset();
    mutation.reset();
  };

  return (
    <>
      <Button onClick={() => setOpen(true)} type="button" variant="ghost">
        <Flag aria-hidden="true" className="size-4" /> Báo cáo
      </Button>
      <Dialog open={open} onOpenChange={(next) => !next && close()}>
        <DialogContent closeDisabled={mutation.isPending} size="sm">
          <DialogHeader>
            <DialogTitle>Báo cáo nội dung</DialogTitle>
            <DialogDescription>
              Báo cáo sẽ được quản trị viên xem xét. Nội dung không tự động bị ẩn.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            {submitted ? (
              <p role="status">Đã gửi báo cáo. Cảm ơn bạn đã cung cấp thông tin.</p>
            ) : (
              <form
                className="space-y-4"
                id={formId}
                onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
              >
                <label className="block space-y-1" htmlFor={`${formId}-reason`}>
                  <span className="text-sm font-medium">Lý do</span>
                  <select
                    className={fieldControlStyles()}
                    id={`${formId}-reason`}
                    {...form.register('reason')}
                  >
                    <option value="">Chọn lý do</option>
                    {reasons.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <FieldErrorMessage
                  id={`${formId}-reason-error`}
                  message={form.formState.errors.reason?.message}
                />
                <label className="block space-y-1" htmlFor={`${formId}-details`}>
                  <span className="text-sm font-medium">Chi tiết</span>
                  <Textarea id={`${formId}-details`} rows={5} {...form.register('details')} />
                </label>
                <FieldErrorMessage
                  id={`${formId}-details-error`}
                  message={form.formState.errors.details?.message}
                />
                {form.formState.errors.root?.message === undefined ? null : (
                  <FormLevelError>{form.formState.errors.root.message}</FormLevelError>
                )}
              </form>
            )}
          </DialogBody>
          <DialogFooter>
            <Button disabled={mutation.isPending} onClick={close} type="button">
              {submitted ? 'Đóng' : 'Hủy'}
            </Button>
            {submitted ? null : (
              <Button disabled={mutation.isPending} form={formId} type="submit" variant="primary">
                {mutation.isPending ? 'Đang gửi...' : 'Gửi báo cáo'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
