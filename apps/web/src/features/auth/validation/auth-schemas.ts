import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .email('Vui lòng nhập địa chỉ email hợp lệ.')
  .max(320, 'Email không được dài quá 320 ký tự.')
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string()
  .min(12, 'Mật khẩu phải có ít nhất 12 ký tự.')
  .max(128, 'Mật khẩu không được dài quá 128 ký tự.')
  .refine((value) => value.trim().length > 0, 'Mật khẩu không được chỉ gồm khoảng trắng.');

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập tên hiển thị.')
  .max(120, 'Tên hiển thị không được dài quá 120 ký tự.');

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu.')
    .max(128, 'Mật khẩu không được dài quá 128 ký tự.'),
});

export const registerSchema = z
  .object({
    email: emailSchema,
    displayName: displayNameSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu.'),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp.',
    path: ['confirmPassword'],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Vui lòng nhập mật khẩu hiện tại.')
      .max(128, 'Mật khẩu không được dài quá 128 ký tự.'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới.'),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'Mật khẩu mới xác nhận không khớp.',
    path: ['confirmPassword'],
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
    path: ['newPassword'],
  });

export const updateProfileSchema = z.object({
  displayName: displayNameSchema,
});
