import { Archive, EyeOff, FilePenLine, Globe2 } from 'lucide-react';

import type { StatusPresentation } from '@web/components/status/status-presentation';

import type { FlightPlanTemplateStatus } from './types';

export const flightPlanTemplateStatusPresentations: Readonly<
  Record<FlightPlanTemplateStatus, StatusPresentation>
> = {
  DRAFT: { icon: FilePenLine, label: 'Bản nháp', variant: 'neutral' },
  PUBLISHED: { icon: Globe2, label: 'Đã công bố', variant: 'success' },
  HIDDEN: { icon: EyeOff, label: 'Đang ẩn', variant: 'warning' },
  ARCHIVED: { icon: Archive, label: 'Đã lưu trữ', variant: 'inactive' },
};
