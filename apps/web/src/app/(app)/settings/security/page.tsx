import { ChangePasswordForm } from '@web/features/auth/components/change-password-form';

export default function SecuritySettingsPage() {
  return (
    <section aria-labelledby="security-heading" className="max-w-2xl">
      <p className="text-sm font-medium text-primary">Cài đặt</p>
      <h1 className="mt-2 text-2xl font-semibold" id="security-heading">
        Bảo mật
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Đổi mật khẩu để đăng xuất khỏi tất cả phiên SkyRoute đang hoạt động.
      </p>
      <ChangePasswordForm />
    </section>
  );
}
