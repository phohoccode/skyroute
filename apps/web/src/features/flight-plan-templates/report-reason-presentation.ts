import type { FlightPlanTemplateReportReason } from './types';

type ReportReasonOption = Readonly<{
  label: string;
  value: FlightPlanTemplateReportReason;
}>;

const reportReasonLabels: Readonly<Record<FlightPlanTemplateReportReason, string>> = {
  HARASSMENT_OR_ABUSE: 'Quấy rối hoặc lạm dụng',
  INAPPROPRIATE_CONTENT: 'Nội dung không phù hợp',
  INTELLECTUAL_PROPERTY: 'Sở hữu trí tuệ',
  MISLEADING_INFORMATION: 'Thông tin gây hiểu nhầm',
  OFF_TOPIC: 'Không liên quan',
  OTHER: 'Lý do khác',
  PERSONAL_INFORMATION: 'Thông tin cá nhân',
  PRIVACY: 'Quyền riêng tư',
  SAFETY_OR_LEGAL_MISREPRESENTATION: 'Sai lệch về an toàn hoặc pháp lý',
  SPAM: 'Nội dung rác',
};

const templateReasonValues = [
  'SPAM',
  'MISLEADING_INFORMATION',
  'PRIVACY',
  'INTELLECTUAL_PROPERTY',
  'INAPPROPRIATE_CONTENT',
  'SAFETY_OR_LEGAL_MISREPRESENTATION',
  'OTHER',
] as const satisfies readonly FlightPlanTemplateReportReason[];

const reviewReasonValues = [
  'SPAM',
  'HARASSMENT_OR_ABUSE',
  'PERSONAL_INFORMATION',
  'OFF_TOPIC',
  'INAPPROPRIATE_CONTENT',
  'SAFETY_OR_LEGAL_MISREPRESENTATION',
  'OTHER',
] as const satisfies readonly FlightPlanTemplateReportReason[];

function toOptions(
  values: readonly FlightPlanTemplateReportReason[],
): readonly ReportReasonOption[] {
  return values.map((value) => ({ label: reportReasonLabels[value], value }));
}

export const templateReportReasonOptions = toOptions(templateReasonValues);
export const reviewReportReasonOptions = toOptions(reviewReasonValues);
export const allReportReasonOptions = toOptions(
  Object.keys(reportReasonLabels) as FlightPlanTemplateReportReason[],
);

export function getReportReasonLabel(reason: string): string {
  return reason in reportReasonLabels
    ? reportReasonLabels[reason as FlightPlanTemplateReportReason]
    : 'Lý do không xác định';
}
