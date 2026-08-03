'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Save, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { FormEvent } from 'react';
import type { z } from 'zod';

import {
  getAccountStatusPresentation,
  getRolePresentation,
} from '@web/components/status/access-status-presentations';
import { StatusBadge } from '@web/components/status/status-badge';
import { dashboardQueryKeys } from '@web/features/dashboard/api/dashboard-api';

import { getAuthErrorMessage, getAuthFieldError } from '../errors/auth-error-messages';
import { useAuth } from '../hooks/use-auth';
import { updateProfileSchema } from '../validation/auth-schemas';
import { AuthTextInput, FieldMessage, FormErrorAlert, SubmitButton } from './auth-form-elements';

type UpdateProfileFormValues = z.input<typeof updateProfileSchema>;

export function UpdateProfileForm() {
  const { state, updateProfile } = useAuth();
  const queryClient = useQueryClient();
  const hydratedUserIdRef = useRef<string | null>(null);
  const submissionRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const user = state.status === 'authenticated' ? state.user : null;
  const form = useForm<UpdateProfileFormValues>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { displayName: user?.displayName ?? '' },
    mode: 'onChange',
  });

  useEffect(() => {
    if (user === null) {
      hydratedUserIdRef.current = null;
      return;
    }

    if (hydratedUserIdRef.current !== user.id) {
      form.reset({ displayName: user.displayName });
      hydratedUserIdRef.current = user.id;
    }
  }, [form, user]);

  if (user === null) {
    return null;
  }

  const displayNameField = form.register('displayName', {
    onChange: () => {
      setSubmitError(null);
      setSubmitSuccess(false);
    },
  });

  const submitProfileUpdate = async (input: UpdateProfileFormValues) => {
    setSubmitError(null);
    setSubmitSuccess(false);

    try {
      const value = updateProfileSchema.parse(input);
      const updatedUser = await updateProfile({ displayName: value.displayName });
      form.reset({ displayName: updatedUser.displayName });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
      setSubmitSuccess(true);
    } catch (error) {
      const fieldError = getAuthFieldError(error, 'profile');
      if (fieldError?.field === 'displayName') {
        form.setError(
          'displayName',
          { message: fieldError.message, type: 'server' },
          { shouldFocus: true },
        );
      } else {
        setSubmitError(getAuthErrorMessage(error, 'profile'));
      }
    }
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (submissionRef.current) {
      event.preventDefault();
      return;
    }

    submissionRef.current = true;
    void form.handleSubmit(
      async (input) => {
        try {
          await submitProfileUpdate(input);
        } finally {
          submissionRef.current = false;
        }
      },
      () => {
        submissionRef.current = false;
      },
    )(event);
  };

  return (
    <div className="mt-6 space-y-6">
      <dl className="grid gap-4 text-sm sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-muted-foreground">Email</dt>
          <dd className="mt-1 truncate font-medium" title={user.email}>
            {user.email}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Vai trò</dt>
          <dd className="mt-1">
            <StatusBadge presentation={getRolePresentation(user.role)} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Trạng thái tài khoản</dt>
          <dd className="mt-1">
            <StatusBadge presentation={getAccountStatusPresentation(user.status)} />
          </dd>
        </div>
      </dl>

      <form className="max-w-md space-y-5" noValidate onSubmit={onSubmit}>
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="profile-display-name">
            Tên hiển thị
          </label>
          <AuthTextInput
            aria-describedby={
              form.formState.errors.displayName === undefined
                ? 'profile-display-name-helper'
                : 'profile-display-name-helper profile-display-name-error'
            }
            aria-invalid={form.formState.errors.displayName === undefined ? undefined : true}
            autoComplete="name"
            id="profile-display-name"
            icon={UserRound}
            placeholder="Ví dụ: Nguyễn Minh Anh"
            {...displayNameField}
          />
          <FieldMessage
            error={form.formState.errors.displayName?.message}
            errorId="profile-display-name-error"
            helper="Tên này xuất hiện trong không gian làm việc và khu vực tài khoản."
            helperId="profile-display-name-helper"
          />
        </div>

        {submitError === null ? null : <FormErrorAlert>{submitError}</FormErrorAlert>}
        {submitSuccess ? (
          <p
            className="motion-feedback-enter flex items-center gap-2 text-sm text-[var(--status-success-foreground)]"
            role="status"
          >
            <CheckCircle2 aria-hidden="true" className="size-4" />
            Đã cập nhật hồ sơ.
          </p>
        ) : null}
        <SubmitButton
          disabled={!form.formState.isDirty || form.formState.errors.displayName !== undefined}
          icon={Save}
          idleLabel="Lưu thay đổi"
          isSubmitting={form.formState.isSubmitting}
          loadingLabel="Đang lưu..."
        />
      </form>
    </div>
  );
}
