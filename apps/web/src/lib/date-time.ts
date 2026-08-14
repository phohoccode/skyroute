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

export function formatUiDurationSeconds(
  value: number | string | null,
  fallback = 'Không có dữ liệu',
): string {
  if (value === null) return fallback;
  const seconds = Math.round(Number(value));
  if (!Number.isFinite(seconds) || seconds < 0) return fallback;
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainder = seconds % 60;
  const parts = [
    hours > 0 ? `${formatUiNumber(hours)} giờ` : null,
    minutes > 0 ? `${formatUiNumber(minutes)} phút` : null,
    remainder > 0 || (hours === 0 && minutes === 0) ? `${formatUiNumber(remainder)} giây` : null,
  ];
  return parts.filter((part): part is string => part !== null).join(' ');
}

export function getUiTimeZone(): string {
  return Intl.DateTimeFormat(UI_LOCALE).resolvedOptions().timeZone;
}
