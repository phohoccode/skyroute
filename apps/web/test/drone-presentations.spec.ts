import { describe, expect, it } from 'vitest';

import {
  batterySpecificationSourceLabels,
  formatActiveBatteryCount,
  formatBatteryHealth,
  formatMetric,
  getDroneConfigurationLabel,
  getDroneConfigurationName,
  getInventoryLifecycle,
} from '@web/features/drones/drone-presentations';
import type { UserDrone } from '@web/features/drones/types';

const customDrone: UserDrone = {
  id: 'custom-1',
  displayName: 'Drone khảo sát',
  archived: false,
  createdAt: '2026-07-20T00:00:00.000Z',
  updatedAt: '2026-07-20T00:00:00.000Z',
  flightPlanSpecification: {
    available: true,
    maximumSpeedMps: 20,
    source: 'USER_PROVIDED_CONFIGURATION',
  },
  configuration: {
    type: 'CUSTOM',
    label: 'User-provided configuration',
    specs: {
      weightKg: 1.25,
      cruiseSpeedMps: 12,
      maxSpeedMps: 20,
      maxWindSpeedMps: 10,
      nominalFlightMinutes: 35,
    },
  },
};

describe('drone presentation helpers', () => {
  it('maps backend lifecycle and source values to Vietnamese UI labels', () => {
    expect(getInventoryLifecycle(false)).toBe('ACTIVE');
    expect(getInventoryLifecycle(true)).toBe('ARCHIVED');
    expect(batterySpecificationSourceLabels.STANDARD_MODEL).toBe('Từ danh mục SkyRoute');
    expect(batterySpecificationSourceLabels.USER_PROVIDED_CONFIGURATION).toBe(
      'Thông số do bạn nhập',
    );
    expect(getDroneConfigurationLabel(customDrone)).toBe('Thông số do bạn nhập');
    expect(getDroneConfigurationName(customDrone)).toBe('Drone tùy chỉnh');
  });

  it('formats technical values and counts using Vietnamese number conventions', () => {
    expect(formatMetric('4000.000', 'mAh')).toBe('4.000 mAh');
    expect(formatMetric('36.800', 'phút')).toBe('36,8 phút');
    expect(formatBatteryHealth('80.00')).toBe('80%');
    expect(formatActiveBatteryCount(0)).toBe('Chưa có pin hoạt động');
    expect(formatActiveBatteryCount(1)).toBe('1 pin đang hoạt động');
    expect(formatActiveBatteryCount(2)).toBe('2 pin đang hoạt động');
  });
});
