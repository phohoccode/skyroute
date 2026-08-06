import { describe, expect, it } from 'vitest';

import {
  FINAL_FLIGHT_PLAN_WIZARD_STEP,
  FLIGHT_PLAN_WIZARD_STEPS,
  getFirstInvalidFlightPlanFieldId,
  getInvalidFlightPlanWizardStep,
  getNextFlightPlanWizardStep,
  getPreviousFlightPlanWizardStep,
  INITIAL_FLIGHT_PLAN_WIZARD_STEP,
} from '@web/features/flight-plans/components/flight-plan-wizard-steps';
import { collectFlightPlanWizardIssues } from '@web/features/flight-plans/components/flight-plan-wizard-validation';

describe('flight plan wizard steps', () => {
  it('keeps stable step identifiers, order, labels, and current-step validation fields', () => {
    expect(FLIGHT_PLAN_WIZARD_STEPS).toEqual([
      { fields: ['name', 'userDroneId'], id: 'drone', label: 'Drone', number: 1 },
      {
        fields: ['batteryId', 'scheduledAt', 'reservePercent'],
        id: 'battery-time',
        label: 'Pin và thời gian',
        number: 2,
      },
      { fields: [], id: 'route', label: 'Lộ trình', number: 3 },
    ]);
    expect(INITIAL_FLIGHT_PLAN_WIZARD_STEP).toBe('drone');
    expect(FINAL_FLIGHT_PLAN_WIZARD_STEP).toBe('route');
  });

  it('navigates without moving beyond the wizard boundaries', () => {
    expect(getPreviousFlightPlanWizardStep('drone')).toBeNull();
    expect(getNextFlightPlanWizardStep('drone')).toBe('battery-time');
    expect(getPreviousFlightPlanWizardStep('route')).toBe('battery-time');
    expect(getNextFlightPlanWizardStep('route')).toBeNull();
  });

  it('routes final validation failures to the earliest invalid step and field', () => {
    const metadataErrors = { name: { message: 'Required', type: 'custom' } };
    const scheduleErrors = { scheduledAt: { message: 'Required', type: 'custom' } };
    const routeErrors = { waypoints: { message: 'Required', type: 'custom' } };

    expect(getInvalidFlightPlanWizardStep(metadataErrors)).toBe('drone');
    expect(getFirstInvalidFlightPlanFieldId(metadataErrors, 'drone')).toBe('flight-plan-name');
    expect(getInvalidFlightPlanWizardStep(scheduleErrors)).toBe('battery-time');
    expect(getFirstInvalidFlightPlanFieldId(scheduleErrors, 'battery-time')).toBe(
      'flight-plan-scheduled-at',
    );
    expect(getInvalidFlightPlanWizardStep(routeErrors)).toBe('route');
    expect(getFirstInvalidFlightPlanFieldId(routeErrors, 'route')).toBeUndefined();
  });

  it('maps nested route validation errors to the corresponding waypoint control', () => {
    expect(
      collectFlightPlanWizardIssues({
        waypoints: { 1: { speedMps: { message: 'Tốc độ không hợp lệ.', type: 'custom' } } },
      }),
    ).toEqual([
      {
        id: 'wizard-waypoints.1.speedMps',
        itemLabel: 'Điểm 2 - Tốc độ',
        message: 'Tốc độ không hợp lệ.',
        targetId: 'waypoints.1.speedMps',
      },
    ]);
  });
});
