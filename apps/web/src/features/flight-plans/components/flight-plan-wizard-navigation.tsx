import { ArrowLeft, ArrowRight, LoaderCircle, Save } from 'lucide-react';

import { buttonStyles } from '@web/components/ui/button';
import { cn } from '@web/lib/utils';

import {
  FLIGHT_PLAN_WIZARD_STEPS,
  INITIAL_FLIGHT_PLAN_WIZARD_STEP,
  type FlightPlanWizardStepId,
} from './flight-plan-wizard-steps';

const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });

export function FlightPlanWizardProgress({
  currentStep,
}: Readonly<{ currentStep: FlightPlanWizardStepId }>) {
  return (
    <ol aria-label="Các bước lập kế hoạch bay" className="grid gap-2 sm:grid-cols-3">
      {FLIGHT_PLAN_WIZARD_STEPS.map((step) => (
        <li
          className={cn(
            'border px-3 py-2 text-sm font-medium',
            step.id === currentStep
              ? 'border-primary bg-accent text-accent-foreground'
              : 'text-muted-foreground',
          )}
          key={step.id}
        >
          {step.number}. {step.label}
        </li>
      ))}
    </ol>
  );
}

type ContinueActionsProps = Readonly<{
  currentStep: FlightPlanWizardStepId;
  disabled: boolean;
  isSaving: boolean;
  onBack(): void;
  onContinue(): void;
}>;

export function FlightPlanWizardContinueActions({
  currentStep,
  disabled,
  isSaving,
  onBack,
  onContinue,
}: ContinueActionsProps) {
  return (
    <div className="flex flex-wrap justify-between gap-3 border-t pt-5">
      <button
        className={secondaryButtonClassName}
        disabled={currentStep === INITIAL_FLIGHT_PLAN_WIZARD_STEP || isSaving}
        onClick={onBack}
        type="button"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Quay lại
      </button>
      <button
        className={primaryButtonClassName}
        disabled={disabled}
        key="wizard-continue"
        onClick={onContinue}
        type="button"
      >
        Tiếp tục
        <ArrowRight aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

type FinalActionsProps = Readonly<{
  disabled: boolean;
  isCreate: boolean;
  isSaving: boolean;
  onBack(): void;
}>;

export function FlightPlanWizardFinalActions({
  disabled,
  isCreate,
  isSaving,
  onBack,
}: FinalActionsProps) {
  return (
    <div className="flex flex-wrap justify-between gap-3 border-t pt-5">
      <button
        className={secondaryButtonClassName}
        disabled={isSaving}
        onClick={onBack}
        type="button"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Quay lại
      </button>
      <button
        className={primaryButtonClassName}
        disabled={disabled}
        key="wizard-final-save"
        name="intent"
        type="submit"
        value={isCreate ? 'create-flight-plan' : 'save-flight-plan'}
      >
        {isSaving ? (
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <Save aria-hidden="true" className="size-4" />
        )}
        {isSaving ? 'Đang lưu lộ trình...' : isCreate ? 'Tạo kế hoạch bay' : 'Lưu kế hoạch bay'}
      </button>
    </div>
  );
}
