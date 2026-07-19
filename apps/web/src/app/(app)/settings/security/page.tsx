import { ChangePasswordForm } from '@web/features/auth/components/change-password-form';

export default function SecuritySettingsPage() {
  return (
    <section aria-labelledby="security-heading" className="max-w-2xl">
      <p className="text-sm font-medium text-primary">Settings</p>
      <h1 className="mt-2 text-2xl font-semibold" id="security-heading">
        Security
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Change your password to sign out all active SkyRoute sessions.
      </p>
      <ChangePasswordForm />
    </section>
  );
}
