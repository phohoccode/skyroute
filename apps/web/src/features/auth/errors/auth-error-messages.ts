import { ApiClientError } from '../api/api-client';

export type AuthErrorContext = 'change-password' | 'login' | 'profile' | 'register';

const messages: Readonly<Record<AuthErrorContext, Readonly<Record<string, string>>>> = {
  login: {
    ACCOUNT_ARCHIVED: 'Tài khoản này đã được lưu trữ.',
    ACCOUNT_LOCKED: 'Tài khoản này đã bị khóa.',
    INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng.',
  },
  register: {
    EMAIL_ALREADY_EXISTS: 'Đã có tài khoản sử dụng email này.',
  },
  profile: {
    ACCOUNT_ARCHIVED: 'Tài khoản này đã được lưu trữ.',
    ACCOUNT_LOCKED: 'Tài khoản này đã bị khóa.',
    AUTHENTICATION_REQUIRED: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
    INVALID_ACCESS_TOKEN: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
  },
  'change-password': {
    ACCOUNT_ARCHIVED: 'Tài khoản này đã được lưu trữ.',
    ACCOUNT_LOCKED: 'Tài khoản này đã bị khóa.',
    INVALID_ACCESS_TOKEN: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
    INVALID_CURRENT_PASSWORD: 'Mật khẩu hiện tại không đúng.',
    PASSWORD_REUSE_NOT_ALLOWED: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  },
};

export function getAuthErrorMessage(error: unknown, context: AuthErrorContext): string {
  if (!(error instanceof ApiClientError)) {
    return 'Hiện không thể kết nối với SkyRoute. Vui lòng thử lại.';
  }

  if (error.options.status === 0 || error.options.code.startsWith('API_')) {
    return 'Hiện không thể kết nối với SkyRoute. Vui lòng thử lại.';
  }

  if (error.options.status === 429 || error.options.code === 'TOO_MANY_REQUESTS') {
    const retryAfter = error.options.retryAfterSeconds;

    return retryAfter === undefined
      ? 'Bạn đã thử quá nhiều lần. Vui lòng chờ một lúc rồi thử lại.'
      : `Bạn đã thử quá nhiều lần. Hãy thử lại sau ${retryAfter} giây.`;
  }

  if (error.options.code === 'SERVICE_UNAVAILABLE' || error.options.status >= 500) {
    return 'SkyRoute tạm thời không khả dụng. Vui lòng thử lại sau ít phút.';
  }

  return messages[context][error.options.code] ?? 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.';
}
