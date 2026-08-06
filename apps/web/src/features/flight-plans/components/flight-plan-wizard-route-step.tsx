import type { FormEventHandler, ReactNode } from 'react';

import { FlightPlanWizardFinalActions } from './flight-plan-wizard-navigation';

type FlightPlanWizardRouteStepProps = Readonly<{
  children: ReactNode;
  isCreate: boolean;
  isSaving: boolean;
  onBack(): void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  referenceError: boolean;
  showDraftSaveFailure: boolean;
}>;

export function FlightPlanWizardRouteStep({
  children,
  isCreate,
  isSaving,
  onBack,
  onSubmit,
  referenceError,
  showDraftSaveFailure,
}: FlightPlanWizardRouteStepProps) {
  return (
    <form
      className="motion-step-enter space-y-6"
      data-testid="flight-plan-final-form"
      noValidate
      onSubmit={onSubmit}
    >
      {children}
      <FlightPlanWizardFinalActions
        disabled={isSaving || referenceError}
        isCreate={isCreate}
        isSaving={isSaving}
        onBack={onBack}
      />
      {showDraftSaveFailure ? (
        <p className="text-sm text-warning" role="status">
          Đã tạo bản nháp nhưng chưa lưu được lộ trình. Hãy sửa lộ trình và thử lại; hệ thống sẽ
          không tạo kế hoạch trùng.
        </p>
      ) : null}
    </form>
  );
}
