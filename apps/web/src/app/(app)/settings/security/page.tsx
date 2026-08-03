import type { Metadata } from 'next';

import { ChangePasswordForm } from '@web/features/auth/components/change-password-form';
import { UpdateProfileForm } from '@web/features/auth/components/update-profile-form';

export const metadata: Metadata = { title: 'Bảo mật tài khoản' };

export default function SecuritySettingsPage() {
  return (
    <div className="max-w-5xl">
      <p className="text-sm font-medium text-primary">Cài đặt</p>
      <h1 className="mt-2 text-2xl font-semibold" id="account-settings-heading">
        Cài đặt tài khoản
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Quản lý thông tin hiển thị và bảo mật của tài khoản SkyRoute.
      </p>

      <div className="mt-8 grid gap-10 xl:grid-cols-2 xl:gap-12">
        <section aria-labelledby="profile-heading">
          <h2 className="text-lg font-semibold" id="profile-heading">
            Hồ sơ
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Cập nhật tên hiển thị mà các khu vực trong SkyRoute sử dụng.
          </p>
          <UpdateProfileForm />
        </section>

        <section
          aria-labelledby="password-heading"
          className="border-t pt-8 xl:border-l xl:border-t-0 xl:pl-12 xl:pt-0"
        >
          <h2 className="text-lg font-semibold" id="password-heading">
            Đổi mật khẩu
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Đổi mật khẩu sẽ đăng xuất tài khoản khỏi tất cả phiên đang hoạt động.
          </p>
          <ChangePasswordForm />
        </section>
      </div>
    </div>
  );
}
