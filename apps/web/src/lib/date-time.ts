export const UI_LOCALE = 'vi-VN';

const dateTimeFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const numberFormatter = new Intl.NumberFormat(UI_LOCALE);

export function formatUiDateTime(
  value: string | Date | null,
  fallback = 'Không có dữ liệu',
): string {
  if (value === null) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : dateTimeFormatter.format(date);
}

export function formatUiNumber(value: number): string {
  return numberFormatter.format(value);
}

export function getUiTimeZone(): string {
  return Intl.DateTimeFormat(UI_LOCALE).resolvedOptions().timeZone;
}
