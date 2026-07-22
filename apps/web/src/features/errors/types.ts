export const uiErrorCategories = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'VALIDATION',
  'NETWORK',
  'SERVER',
  'UNKNOWN',
] as const;

export type UiErrorCategory = (typeof uiErrorCategories)[number];

export type NormalizedUiError = Readonly<{
  category: UiErrorCategory;
  code: string;
  referenceId: string | null;
  retryAfterSeconds?: number;
  status: number | null;
}>;

export type ErrorPageContext = 'PUBLIC' | 'WORKSPACE' | 'ADMIN';
