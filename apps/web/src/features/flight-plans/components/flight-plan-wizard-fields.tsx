import type { ChangeEvent } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import Link from 'next/link';

import { FieldErrorMessage } from '@web/components/shared/form-validation';
import { useUnsavedNavigationRequest } from '@web/components/shared/unsaved-navigation-guard';
import { fieldControlStyles } from '@web/components/ui/form-controls';
import type { Battery, UserDrone } from '@web/features/drones/types';

import {
  FLIGHT_PLAN_RESERVE_PERCENT,
  type FlightPlanFormValues,
} from '../validation/flight-plan-schemas';

const inputClassName = fieldControlStyles();

type DroneStepProps = Readonly<{
  drones: readonly UserDrone[];
  isLoading: boolean;
  isSaving: boolean;
}>;

export function FlightPlanDroneStep({ drones, isLoading, isSaving }: DroneStepProps) {
  const form = useFormContext<FlightPlanFormValues>();
  const droneField = form.register('userDroneId');
  const requestNavigation = useUnsavedNavigationRequest();
  const compatibleDroneCount = drones.filter(
    (drone) => drone.flightPlanSpecification.available,
  ).length;

  const handleDroneChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    if (
      event.target.value !== form.getValues('userDroneId') &&
      form.getValues('batteryId') !== ''
    ) {
      form.setValue('batteryId', '', { shouldDirty: true, shouldValidate: true });
    }
    void droneField.onChange(event);
  };

  return (
    <fieldset className="motion-step-enter space-y-5" disabled={isSaving}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="flight-plan-name">
          Tên kế hoạch
        </label>
        <input
          aria-describedby={
            form.formState.errors.name === undefined ? undefined : 'flight-plan-name-error'
          }
          aria-invalid={form.formState.errors.name === undefined ? undefined : true}
          className={inputClassName}
          id="flight-plan-name"
          {...form.register('name')}
        />
        <FieldErrorMessage
          id="flight-plan-name-error"
          message={form.formState.errors.name?.message}
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="flight-plan-drone">
          Drone đang hoạt động
        </label>
        <select
          aria-describedby={
            [
              compatibleDroneCount === 0 && !isLoading ? 'flight-plan-drone-availability' : null,
              form.formState.errors.userDroneId === undefined ? null : 'flight-plan-drone-error',
            ]
              .filter((value): value is string => value !== null)
              .join(' ') || undefined
          }
          aria-invalid={form.formState.errors.userDroneId === undefined ? undefined : true}
          className={inputClassName}
          disabled={isLoading || compatibleDroneCount === 0}
          id="flight-plan-drone"
          {...droneField}
          onChange={handleDroneChange}
        >
          <option value="">
            {isLoading ? 'Đang tải drone đang hoạt động...' : 'Chọn drone đang hoạt động'}
          </option>
          {drones.map((drone) => (
            <option
              disabled={!drone.flightPlanSpecification.available}
              key={drone.id}
              value={drone.id}
            >
              {drone.displayName} (
              {drone.flightPlanSpecification.available
                ? drone.configuration.type === 'STANDARD'
                  ? 'Mẫu tiêu chuẩn'
                  : 'Cấu hình tùy chỉnh'
                : 'Chưa đủ thông số kỹ thuật'}
              )
            </option>
          ))}
        </select>
        {!isLoading && drones.length === 0 ? (
          <p className="text-sm text-muted-foreground" role="status">
            Không có drone đang hoạt động. Hãy thêm drone trước khi tạo kế hoạch.
          </p>
        ) : null}
        {!isLoading && drones.length > 0 && compatibleDroneCount === 0 ? (
          <p
            className="text-sm text-muted-foreground"
            id="flight-plan-drone-availability"
            role="status"
          >
            Không có drone nào đủ thông số kỹ thuật để tạo kế hoạch bay.{' '}
            <Link
              className="font-medium text-primary underline underline-offset-4"
              href="/drones"
              onClick={(event) => {
                if (requestNavigation('/drones')) event.preventDefault();
              }}
            >
              Cập nhật drone
            </Link>
          </p>
        ) : null}
        <FieldErrorMessage
          id="flight-plan-drone-error"
          message={form.formState.errors.userDroneId?.message}
        />
      </div>
    </fieldset>
  );
}

type BatteryTimeStepProps = Readonly<{
  batteries: readonly Battery[];
  batteryReferenceError?: string;
  drones: readonly UserDrone[];
  isLoading: boolean;
  isSaving: boolean;
}>;

export function FlightPlanBatteryTimeStep({
  batteries,
  batteryReferenceError,
  drones,
  isLoading,
  isSaving,
}: BatteryTimeStepProps) {
  const form = useFormContext<FlightPlanFormValues>();
  const selectedDroneId = useWatch({ control: form.control, name: 'userDroneId' });
  const selectedBatteryId = useWatch({ control: form.control, name: 'batteryId' });
  const selectedReservePercent = useWatch({ control: form.control, name: 'reservePercent' });
  const selectedDrone = drones.find((drone) => drone.id === selectedDroneId);
  const selectedBattery = batteries.find((battery) => battery.id === selectedBatteryId);
  const selectedBatteries = batteries.filter((battery) => battery.userDroneId === selectedDroneId);

  return (
    <fieldset className="motion-step-enter grid gap-5 md:grid-cols-2" disabled={isSaving}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="flight-plan-battery">
          Pin cho drone đã chọn
        </label>
        <select
          aria-describedby={
            form.formState.errors.batteryId === undefined ? undefined : 'flight-plan-battery-error'
          }
          aria-invalid={form.formState.errors.batteryId === undefined ? undefined : true}
          className={inputClassName}
          disabled={selectedDrone === undefined || isLoading || selectedBatteries.length === 0}
          id="flight-plan-battery"
          {...form.register('batteryId')}
        >
          <option value="">
            {selectedDrone === undefined
              ? 'Hãy chọn drone trước'
              : isLoading
                ? 'Đang tải pin...'
                : 'Chọn pin'}
          </option>
          {batteryReferenceError !== undefined ? (
            <option disabled value={selectedBatteryId}>
              {selectedBattery === undefined
                ? 'Pin đã chọn không khả dụng'
                : 'Pin đã chọn thuộc drone khác'}
            </option>
          ) : null}
          {selectedBatteries.map((battery) => (
            <option key={battery.id} value={battery.id}>
              {battery.name}
            </option>
          ))}
        </select>
        {selectedDrone !== undefined && !isLoading && selectedBatteries.length === 0 ? (
          <p className="text-sm text-muted-foreground" role="status">
            Drone này chưa có pin đang hoạt động.
          </p>
        ) : null}
        <FieldErrorMessage
          id="flight-plan-battery-error"
          message={form.formState.errors.batteryId?.message}
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="flight-plan-scheduled-at">
          Thời gian dự kiến theo giờ địa phương
        </label>
        <input
          aria-describedby={
            form.formState.errors.scheduledAt === undefined
              ? 'flight-plan-scheduled-at-help'
              : 'flight-plan-scheduled-at-help flight-plan-scheduled-at-error'
          }
          aria-invalid={form.formState.errors.scheduledAt === undefined ? undefined : true}
          className={inputClassName}
          id="flight-plan-scheduled-at"
          type="datetime-local"
          {...form.register('scheduledAt')}
        />
        <p className="text-xs text-muted-foreground" id="flight-plan-scheduled-at-help">
          Được lưu dưới dạng timestamp ISO theo múi giờ địa phương.
        </p>
        <FieldErrorMessage
          id="flight-plan-scheduled-at-error"
          message={form.formState.errors.scheduledAt?.message}
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="flight-plan-reserve">
          Tỷ lệ pin dự phòng (%)
        </label>
        <input
          aria-describedby={[
            'flight-plan-reserve-help',
            selectedReservePercent > FLIGHT_PLAN_RESERVE_PERCENT.recommendedMaximum
              ? 'flight-plan-reserve-warning'
              : null,
            form.formState.errors.reservePercent === undefined ? null : 'flight-plan-reserve-error',
          ]
            .filter((value): value is string => value !== null)
            .join(' ')}
          aria-invalid={form.formState.errors.reservePercent === undefined ? undefined : true}
          className={inputClassName}
          id="flight-plan-reserve"
          max={FLIGHT_PLAN_RESERVE_PERCENT.maximum}
          min={FLIGHT_PLAN_RESERVE_PERCENT.minimum}
          step="0.01"
          type="number"
          {...form.register('reservePercent', { valueAsNumber: true })}
        />
        <p className="text-xs text-muted-foreground" id="flight-plan-reserve-help">
          Phần pin tối thiểu bạn muốn còn lại sau khi hoàn thành chuyến bay và quay về. Giá trị càng
          cao thì phần pin có thể dùng cho lộ trình càng ít. Mức mặc định 20% cho phép sử dụng tối
          đa khoảng 80% dung lượng pin hiệu dụng.
        </p>
        {selectedReservePercent > FLIGHT_PLAN_RESERVE_PERCENT.recommendedMaximum &&
        selectedReservePercent <= FLIGHT_PLAN_RESERVE_PERCENT.maximum ? (
          <p
            className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm text-warning"
            id="flight-plan-reserve-warning"
            role="status"
          >
            Mức dự phòng {selectedReservePercent}% cao hơn khoảng mặc định 20–25% và chỉ để lại
            khoảng{' '}
            {Math.max(0, 100 - selectedReservePercent)
              .toFixed(2)
              .replace(/\.00$/, '')}
            % dung lượng hiệu dụng cho lộ trình. Phân tích có thể kết luận pin không đủ.
          </p>
        ) : null}
        <FieldErrorMessage
          id="flight-plan-reserve-error"
          message={form.formState.errors.reservePercent?.message}
        />
      </div>
    </fieldset>
  );
}
