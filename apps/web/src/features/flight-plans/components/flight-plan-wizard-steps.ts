import type { FieldErrors, FieldPath } from 'react-hook-form';

import type { FlightPlanFormValues } from '../validation/flight-plan-schemas';

export type FlightPlanWizardStepId = 'battery-time' | 'drone' | 'route';

export type FlightPlanWizardStep = Readonly<{
  fields: readonly FieldPath<FlightPlanFormValues>[];
  id: FlightPlanWizardStepId;
  label: string;
  number: number;
}>;

export const FLIGHT_PLAN_WIZARD_STEPS: readonly FlightPlanWizardStep[] = [
  { fields: ['name', 'userDroneId'], id: 'drone', label: 'Drone', number: 1 },
  {
    fields: ['batteryId', 'scheduledAt', 'reservePercent'],
    id: 'battery-time',
    label: 'Pin và thời gian',
    number: 2,
  },
  { fields: [], id: 'route', label: 'Lộ trình', number: 3 },
];

export const INITIAL_FLIGHT_PLAN_WIZARD_STEP: FlightPlanWizardStepId = 'drone';
export const FINAL_FLIGHT_PLAN_WIZARD_STEP: FlightPlanWizardStepId = 'route';

export function getFlightPlanWizardStep(id: FlightPlanWizardStepId): FlightPlanWizardStep {
  const step = FLIGHT_PLAN_WIZARD_STEPS.find((candidate) => candidate.id === id);
  if (step === undefined) throw new Error(`Unknown flight plan wizard step: ${id}`);
  return step;
}

export function getNextFlightPlanWizardStep(
  id: FlightPlanWizardStepId,
): FlightPlanWizardStepId | null {
  const index = FLIGHT_PLAN_WIZARD_STEPS.findIndex((step) => step.id === id);
  return FLIGHT_PLAN_WIZARD_STEPS[index + 1]?.id ?? null;
}

export function getPreviousFlightPlanWizardStep(
  id: FlightPlanWizardStepId,
): FlightPlanWizardStepId | null {
  const index = FLIGHT_PLAN_WIZARD_STEPS.findIndex((step) => step.id === id);
  return FLIGHT_PLAN_WIZARD_STEPS[index - 1]?.id ?? null;
}

export function getInvalidFlightPlanWizardStep(
  errors: FieldErrors<FlightPlanFormValues>,
): FlightPlanWizardStepId {
  if (errors.name !== undefined || errors.userDroneId !== undefined) return 'drone';
  if (
    errors.batteryId !== undefined ||
    errors.scheduledAt !== undefined ||
    errors.reservePercent !== undefined
  ) {
    return 'battery-time';
  }
  return 'route';
}

export function getFirstInvalidFlightPlanFieldId(
  errors: FieldErrors<FlightPlanFormValues>,
  step: FlightPlanWizardStepId,
): string | undefined {
  if (step === 'drone') {
    return errors.name === undefined ? 'flight-plan-drone' : 'flight-plan-name';
  }
  if (step === 'battery-time') {
    if (errors.batteryId !== undefined) return 'flight-plan-battery';
    return errors.scheduledAt !== undefined ? 'flight-plan-scheduled-at' : 'flight-plan-reserve';
  }
  return undefined;
}
