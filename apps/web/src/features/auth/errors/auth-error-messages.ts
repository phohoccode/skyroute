import { ApiClientError } from '../api/api-client';

export type AuthErrorContext = 'change-password' | 'login' | 'profile' | 'register';

export type AuthFieldError = Readonly<{
  field:
    'confirmPassword' | 'currentPassword' | 'displayName' | 'email' | 'newPassword' | 'password';
  message: string;
}>;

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
    AUTHENTICATION_REQUIRED: 'Phiên đã hết hạn. Hãy đăng nhập lại.',
    INVALID_ACCESS_TOKEN: 'Phiên đã hết hạn. Hãy đăng nhập lại.',
  },
  'change-password': {
    ACCOUNT_ARCHIVED: 'Tài khoản này đã được lưu trữ.',
    ACCOUNT_LOCKED: 'Tài khoản này đã bị khóa.',
    INVALID_ACCESS_TOKEN: 'Phiên đã hết hạn. Hãy đăng nhập lại.',
    INVALID_CURRENT_PASSWORD: 'Mật khẩu hiện tại không đúng.',
    PASSWORD_REUSE_NOT_ALLOWED: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  },
};

export function getAuthErrorMessage(error: unknown, context: AuthErrorContext): string {
  if (!(error instanceof ApiClientError)) {
    return 'Hiện không thể kết nối với SkyRoute. Hãy thử lại.';
  }

  if (error.options.status === 0 || error.options.code.startsWith('API_')) {
    return 'Hiện không thể kết nối với SkyRoute. Hãy thử lại.';
  }

  if (error.options.status === 429 || error.options.code === 'TOO_MANY_REQUESTS') {
    const retryAfter = error.options.retryAfterSeconds;

    return retryAfter === undefined
      ? 'Bạn đã thử quá nhiều lần. Hãy chờ một lúc rồi thử lại.'
      : `Bạn đã thử quá nhiều lần. Hãy thử lại sau ${retryAfter} giây.`;
  }

  if (error.options.code === 'SERVICE_UNAVAILABLE' || error.options.status >= 500) {
    return 'SkyRoute tạm thời không khả dụng. Hãy thử lại sau ít phút.';
  }

  return messages[context][error.options.code] ?? 'Không thể hoàn tất yêu cầu. Hãy thử lại.';
}

const validationMessageByField: Readonly<Record<AuthFieldError['field'], string>> = {
  confirmPassword: 'Hãy kiểm tra lại mật khẩu xác nhận.',
  currentPassword: 'Hãy kiểm tra lại mật khẩu hiện tại.',
  displayName: 'Hãy nhập tên hiển thị từ 1 đến 120 ký tự.',
  email: 'Hãy nhập địa chỉ email hợp lệ.',
  newPassword: 'Mật khẩu mới phải có từ 12 đến 128 ký tự và không chỉ gồm khoảng trắng.',
  password: 'Mật khẩu phải có từ 12 đến 128 ký tự và không chỉ gồm khoảng trắng.',
};

const fieldsByContext: Readonly<Record<AuthErrorContext, readonly AuthFieldError['field'][]>> = {
  'change-password': ['currentPassword', 'newPassword', 'confirmPassword'],
  login: ['email', 'password'],
  profile: ['displayName'],
  register: ['displayName', 'email', 'password', 'confirmPassword'],
};

export function getAuthFieldError(
  error: unknown,
  context: AuthErrorContext,
): AuthFieldError | null {
  if (!(error instanceof ApiClientError)) return null;

  if (context === 'register' && error.options.code === 'EMAIL_ALREADY_EXISTS') {
    return { field: 'email', message: messages.register.EMAIL_ALREADY_EXISTS };
  }
  if (context === 'change-password' && error.options.code === 'INVALID_CURRENT_PASSWORD') {
    return {
      field: 'currentPassword',
      message: messages['change-password'].INVALID_CURRENT_PASSWORD,
    };
  }
  if (context === 'change-password' && error.options.code === 'PASSWORD_REUSE_NOT_ALLOWED') {
    return {
      field: 'newPassword',
      message: messages['change-password'].PASSWORD_REUSE_NOT_ALLOWED,
    };
  }

  const allowedFields = new Set(fieldsByContext[context]);
  const fieldError = error.options.fieldErrors?.find((item) =>
    allowedFields.has(item.path as AuthFieldError['field']),
  );
  if (fieldError === undefined) return null;

  const field = fieldError.path as AuthFieldError['field'];
  return { field, message: validationMessageByField[field] };
}
