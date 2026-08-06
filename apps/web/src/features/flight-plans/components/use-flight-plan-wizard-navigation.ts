import { useCallback, useState } from 'react';
import type { FieldErrors, UseFormReturn } from 'react-hook-form';

import type { FormValidationIssue } from '@web/components/shared/form-validation';

import type { FlightPlanFormValues } from '../validation/flight-plan-schemas';
import {
  FINAL_FLIGHT_PLAN_WIZARD_STEP,
  getFirstInvalidFlightPlanFieldId,
  getFlightPlanWizardStep,
  getInvalidFlightPlanWizardStep,
  getNextFlightPlanWizardStep,
  getPreviousFlightPlanWizardStep,
  INITIAL_FLIGHT_PLAN_WIZARD_STEP,
  type FlightPlanWizardStepId,
} from './flight-plan-wizard-steps';
import {
  collectFlightPlanWizardIssues,
  createFlightPlanWizardIssue,
} from './flight-plan-wizard-validation';

type FlightPlanWizardNavigation = Readonly<{
  continueFromCurrentStep(batteryReferenceError?: string): Promise<void>;
  currentStep: FlightPlanWizardStepId;
  goBack(): void;
  goToStep(step: FlightPlanWizardStepId): void;
  handleInvalidFinalSave(errors: FieldErrors<FlightPlanFormValues>): void;
  validationErrors: readonly FormValidationIssue[];
}>;

export function useFlightPlanWizardNavigation(
  form: UseFormReturn<FlightPlanFormValues>,
): FlightPlanWizardNavigation {
  const [currentStep, setCurrentStep] = useState<FlightPlanWizardStepId>(
    INITIAL_FLIGHT_PLAN_WIZARD_STEP,
  );
  const [validationErrors, setValidationErrors] = useState<readonly FormValidationIssue[]>([]);

  const goToStep = useCallback((step: FlightPlanWizardStepId): void => setCurrentStep(step), []);

  const goBack = useCallback((): void => {
    const previousStep = getPreviousFlightPlanWizardStep(currentStep);
    if (previousStep === null) return;
    setValidationErrors([]);
    setCurrentStep(previousStep);
  }, [currentStep]);

  const continueFromCurrentStep = useCallback(
    async (batteryReferenceError?: string): Promise<void> => {
      if (currentStep === FINAL_FLIGHT_PLAN_WIZARD_STEP) return;
      if (currentStep === 'battery-time' && batteryReferenceError !== undefined) {
        form.setError('batteryId', { message: batteryReferenceError, type: 'battery-reference' });
        setValidationErrors([createFlightPlanWizardIssue('batteryId', batteryReferenceError)]);
        requestAnimationFrame(() => form.setFocus('batteryId'));
        return;
      }

      const fields = getFlightPlanWizardStep(currentStep).fields;
      const valid = await form.trigger(fields, { shouldFocus: true });
      if (valid) {
        const nextStep = getNextFlightPlanWizardStep(currentStep);
        setValidationErrors([]);
        if (nextStep !== null) setCurrentStep(nextStep);
        return;
      }

      setValidationErrors(
        fields.flatMap((field) => {
          const message = form.getFieldState(field).error?.message;
          return message === undefined ? [] : [createFlightPlanWizardIssue(field, message)];
        }),
      );
    },
    [currentStep, form],
  );

  const handleInvalidFinalSave = useCallback((errors: FieldErrors<FlightPlanFormValues>): void => {
    const invalidStep = getInvalidFlightPlanWizardStep(errors);
    setValidationErrors(collectFlightPlanWizardIssues(errors));
    setCurrentStep(invalidStep);
    requestAnimationFrame(() => {
      const firstFieldId = getFirstInvalidFlightPlanFieldId(errors, invalidStep);
      const firstField =
        firstFieldId === undefined
          ? document.querySelector<HTMLElement>('[aria-invalid="true"]')
          : document.getElementById(firstFieldId);
      firstField?.focus({ preventScroll: false });
    });
  }, []);

  return {
    continueFromCurrentStep,
    currentStep,
    goBack,
    goToStep,
    handleInvalidFinalSave,
    validationErrors,
  };
}
