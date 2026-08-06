import type { FormValidationIssue } from '@web/components/shared/form-validation';

const wizardFieldPresentation: Readonly<
  Record<string, Readonly<{ itemLabel: string; targetId: string }>>
> = {
  batteryId: { itemLabel: 'Pin', targetId: 'flight-plan-battery' },
  name: { itemLabel: 'Tên kế hoạch', targetId: 'flight-plan-name' },
  reservePercent: { itemLabel: 'Tỷ lệ dự phòng', targetId: 'flight-plan-reserve' },
  scheduledAt: { itemLabel: 'Thời gian dự kiến', targetId: 'flight-plan-scheduled-at' },
  userDroneId: { itemLabel: 'Drone', targetId: 'flight-plan-drone' },
  waypoints: { itemLabel: 'Lộ trình', targetId: 'flight-plan-route-editor' },
};

const waypointFieldLabels: Readonly<Record<string, string>> = {
  altitudeMeters: 'Độ cao',
  clientId: 'Điểm hành trình',
  hoverSeconds: 'Thời gian bay treo',
  latitude: 'Vĩ độ',
  longitude: 'Kinh độ',
  speedMps: 'Tốc độ',
  type: 'Loại điểm',
};

export function createFlightPlanWizardIssue(path: string, message: string): FormValidationIssue {
  const direct = wizardFieldPresentation[path];
  if (direct !== undefined) return { id: `wizard-${path}`, message, ...direct };

  const waypointMatch = /^waypoints\.(\d+)\.([A-Za-z]+)$/.exec(path);
  if (waypointMatch !== null) {
    const index = Number(waypointMatch[1]);
    const field = waypointMatch[2] ?? '';
    return {
      id: `wizard-${path}`,
      itemLabel: `Điểm ${index + 1} - ${waypointFieldLabels[field] ?? 'Dữ liệu điểm'}`,
      message,
      targetId: path,
    };
  }

  return {
    id: `wizard-${path || 'form'}`,
    itemLabel: 'Kế hoạch bay',
    message,
    targetId: 'flight-plan-route-editor',
  };
}

export function collectFlightPlanWizardIssues(value: unknown, path = ''): FormValidationIssue[] {
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Readonly<Record<string, unknown>>;
  if (typeof record.message === 'string') {
    return [createFlightPlanWizardIssue(path, record.message)];
  }

  return Object.entries(record).flatMap(([key, child]) => {
    if (key === 'ref' || key === 'type' || key === 'types') return [];
    return collectFlightPlanWizardIssues(child, path.length === 0 ? key : `${path}.${key}`);
  });
}
