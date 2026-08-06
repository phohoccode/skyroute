import {
  Archive,
  BatteryCharging,
  Check,
  ClipboardList,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';

import { getDroneErrorMessage } from '../errors/drone-error-messages';
import {
  batterySpecificationSourceLabels,
  formatActiveBatteryCount,
  formatBatteryHealth,
  formatMetric,
  getDroneConfigurationLabel,
  getDroneConfigurationName,
  getInventoryLifecycle,
  inventoryLifecyclePresentations,
} from '../drone-presentations';
import type { Battery, UserDrone } from '../types';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { StatusBadge } from '@web/components/status/status-badge';
import { buttonStyles } from '@web/components/ui/button';
import { cn } from '@web/lib/utils';

const secondaryButtonClassName = buttonStyles();
const primaryButtonClassName = buttonStyles({ variant: 'primary' });
const cautionButtonClassName = buttonStyles({ variant: 'caution' });

type DroneListPanelProps = Readonly<{
  batteries: readonly Battery[];
  drones: readonly UserDrone[];
  error: unknown;
  isLoading: boolean;
  onAddDrone(): void;
  onRetry(): void;
  onSelectDrone(droneId: string): void;
  selectedDroneId: string | null;
}>;

export function DroneListPanel({
  batteries,
  drones,
  error,
  isLoading,
  onAddDrone,
  onRetry,
  onSelectDrone,
  selectedDroneId,
}: DroneListPanelProps) {
  return (
    <section aria-labelledby="drone-list-heading" className="min-w-0 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold" id="drone-list-heading">
          Danh sách drone
        </h2>
        <span className="text-sm text-muted-foreground">
          {drones.filter((drone) => !drone.archived).length} drone đang hoạt động
        </span>
      </div>
      {isLoading ? <CollectionSkeleton label="Đang tải drone" /> : null}
      {error === null ? null : (
        <QueryError message={getDroneErrorMessage(error, 'load')} onRetry={onRetry} />
      )}
      {!isLoading && error === null && drones.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center">
          <ClipboardList aria-hidden="true" className="mx-auto size-6 text-muted-foreground" />
          <h3 className="mt-3 font-semibold">Chưa có drone</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Thêm drone đầu tiên để bắt đầu tạo kế hoạch bay.
          </p>
          <button className={cn(primaryButtonClassName, 'mt-4')} onClick={onAddDrone} type="button">
            <Plus aria-hidden="true" className="size-4" />
            Thêm drone
          </button>
        </div>
      ) : null}
      <ul className="space-y-3">
        {drones.map((drone) => (
          <DroneCard
            batteryCount={
              batteries.filter((battery) => battery.userDroneId === drone.id && !battery.archived)
                .length
            }
            drone={drone}
            key={drone.id}
            onSelect={() => onSelectDrone(drone.id)}
            selected={selectedDroneId === drone.id}
          />
        ))}
      </ul>
    </section>
  );
}

function DroneCard({
  drone,
  batteryCount,
  onSelect,
  selected,
}: Readonly<{
  batteryCount: number;
  drone: UserDrone;
  onSelect(): void;
  selected: boolean;
}>) {
  const specifications =
    drone.configuration.type === 'STANDARD'
      ? drone.configuration.droneModel
      : drone.configuration.specs;

  return (
    <li>
      <article
        className={cn(
          'rounded-md border bg-card p-4 transition-colors',
          selected && 'border-primary/60 bg-accent/35',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="break-words font-semibold">{drone.displayName}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{getDroneConfigurationName(drone)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {getDroneConfigurationLabel(drone)}
            </p>
          </div>
          <StatusBadge
            presentation={inventoryLifecyclePresentations[getInventoryLifecycle(drone.archived)]}
          />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-3 border-y py-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Khối lượng</dt>
            <dd className="mt-1 font-medium">{formatMetric(specifications.weightKg, 'kg')}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Tốc độ tối đa</dt>
            <dd className="mt-1 font-medium">{formatMetric(specifications.maxSpeedMps, 'm/s')}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Thời gian bay</dt>
            <dd className="mt-1 font-medium">
              {formatMetric(specifications.nominalFlightMinutes, 'phút')}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{formatActiveBatteryCount(batteryCount)}</p>
          <button
            aria-label={`${selected ? 'Đang xem' : 'Xem chi tiết'} ${drone.displayName}`}
            aria-pressed={selected}
            className={cn(
              secondaryButtonClassName,
              selected && 'border-primary bg-accent text-accent-foreground',
            )}
            onClick={onSelect}
            type="button"
          >
            {selected ? <Check aria-hidden="true" className="size-4" /> : null}
            {selected ? 'Đang xem' : 'Xem chi tiết'}
          </button>
        </div>
      </article>
    </li>
  );
}

type DroneDetailPanelProps = Readonly<{
  batteries: readonly Battery[];
  batteriesError: unknown;
  batteriesLoading: boolean;
  drone: UserDrone | null;
  onAddBattery(): void;
  onArchiveBattery(battery: Battery): void;
  onArchiveDrone(): void;
  onEditBattery(battery: Battery): void;
  onEditDrone(): void;
  onRetryBatteries(): void;
}>;

export function DroneDetailPanel({
  batteries,
  batteriesError,
  batteriesLoading,
  drone,
  onAddBattery,
  onArchiveBattery,
  onArchiveDrone,
  onEditBattery,
  onEditDrone,
  onRetryBatteries,
}: DroneDetailPanelProps) {
  if (drone === null) {
    return (
      <section aria-labelledby="drone-detail-heading" className="min-w-0 lg:border-l lg:pl-6">
        <div className="grid min-h-64 place-items-center rounded-md border border-dashed p-6 text-center">
          <div>
            <ClipboardList aria-hidden="true" className="mx-auto size-7 text-muted-foreground" />
            <h2 className="mt-3 font-semibold" id="drone-detail-heading">
              Chọn một drone
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Xem thông số kỹ thuật và quản lý pin của drone đã chọn.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const specifications =
    drone.configuration.type === 'STANDARD'
      ? drone.configuration.droneModel
      : drone.configuration.specs;
  const activeBatteryCount = batteries.filter((battery) => !battery.archived).length;

  return (
    <section
      aria-labelledby="drone-detail-heading"
      className="min-w-0 space-y-6 lg:border-l lg:pl-6"
    >
      <header className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words text-xl font-semibold" id="drone-detail-heading">
              {drone.displayName}
            </h2>
            <StatusBadge
              presentation={inventoryLifecyclePresentations[getInventoryLifecycle(drone.archived)]}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{getDroneConfigurationName(drone)}</p>
          <p className="mt-1 text-sm text-muted-foreground">{getDroneConfigurationLabel(drone)}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            aria-label={`Chỉnh sửa ${drone.displayName}`}
            className={secondaryButtonClassName}
            disabled={drone.archived}
            onClick={onEditDrone}
            type="button"
          >
            <Pencil aria-hidden="true" className="size-4" />
            Chỉnh sửa
          </button>
          <button
            aria-label={`Lưu trữ ${drone.displayName}`}
            className={cautionButtonClassName}
            disabled={drone.archived}
            onClick={onArchiveDrone}
            type="button"
          >
            <Archive aria-hidden="true" className="size-4" />
            Lưu trữ
          </button>
        </div>
      </header>

      <section aria-labelledby="drone-specifications-heading">
        <h3 className="font-semibold" id="drone-specifications-heading">
          Thông số kỹ thuật
        </h3>
        <dl className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
          <Metric label="Khối lượng" value={formatMetric(specifications.weightKg, 'kg')} />
          <Metric
            label="Tốc độ hành trình"
            value={formatMetric(specifications.cruiseSpeedMps, 'm/s')}
          />
          <Metric label="Tốc độ tối đa" value={formatMetric(specifications.maxSpeedMps, 'm/s')} />
          <Metric
            label="Giới hạn gió"
            value={formatMetric(specifications.maxWindSpeedMps, 'm/s')}
          />
          <Metric
            label="Thời gian bay"
            value={formatMetric(specifications.nominalFlightMinutes, 'phút')}
          />
          <Metric label="Nguồn cấu hình" value={getDroneConfigurationLabel(drone)} />
        </dl>
      </section>

      <section aria-labelledby="battery-list-heading" className="border-t pt-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="font-semibold" id="battery-list-heading">
              Pin
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatActiveBatteryCount(activeBatteryCount)}
            </p>
          </div>
          <button
            className={primaryButtonClassName}
            disabled={drone.archived}
            onClick={onAddBattery}
            type="button"
          >
            <Plus aria-hidden="true" className="size-4" />
            Thêm pin
          </button>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Sức khỏe pin cho biết mức độ suy giảm của pin theo thời gian, không phải phần trăm pin còn
          lại.
        </p>

        <div className="mt-5 space-y-4">
          {batteriesLoading ? <CollectionSkeleton label="Đang tải pin" /> : null}
          {batteriesError === null ? null : (
            <QueryError
              message={getDroneErrorMessage(batteriesError, 'load')}
              onRetry={onRetryBatteries}
            />
          )}
          {!batteriesLoading && batteriesError === null && batteries.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center">
              <BatteryCharging
                aria-hidden="true"
                className="mx-auto size-7 text-muted-foreground"
              />
              <h4 className="mt-3 font-semibold">Drone này chưa có pin</h4>
              <p className="mt-1 text-sm text-muted-foreground">
                Thêm pin để có thể chọn drone trong kế hoạch bay và ước tính mức tiêu thụ.
              </p>
            </div>
          ) : null}
          {batteries.map((battery) => (
            <BatteryCard
              battery={battery}
              key={battery.id}
              onArchive={() => onArchiveBattery(battery)}
              onEdit={() => onEditBattery(battery)}
            />
          ))}
        </div>
      </section>
    </section>
  );
}

function BatteryCard({
  battery,
  onArchive,
  onEdit,
}: Readonly<{ battery: Battery; onArchive(): void; onEdit(): void }>) {
  const specs = battery.effectiveSpecifications;

  return (
    <article className="rounded-md border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{battery.name}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Sức khỏe pin:{' '}
            <strong className="font-semibold text-foreground">
              {formatBatteryHealth(specs.healthPercent)}
            </strong>
          </p>
        </div>
        <StatusBadge
          presentation={inventoryLifecyclePresentations[getInventoryLifecycle(battery.archived)]}
        />
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-4 border-y py-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Dung lượng hiệu dụng</dt>
          <dd className="mt-1 font-semibold">
            {formatMetric(specs.capacity.effectiveMilliampHours, specs.capacity.unit)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Thời gian bay</dt>
          <dd className="mt-1 font-semibold">
            {formatMetric(specs.flightTimeBasis.effectiveMinutes, 'phút')}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Số chu kỳ</dt>
          <dd className="mt-1 font-semibold">
            {battery.cycleCount === null
              ? 'Chưa cập nhật'
              : formatMetric(battery.cycleCount, 'chu kỳ')}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Nguồn cấu hình</dt>
          <dd className="mt-1 font-semibold">
            {batterySpecificationSourceLabels[specs.flightTimeBasis.source]}
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          aria-label={`Chỉnh sửa ${battery.name}`}
          className={secondaryButtonClassName}
          disabled={battery.archived}
          onClick={onEdit}
          title="Chỉnh sửa pin"
          type="button"
        >
          <Pencil aria-hidden="true" className="size-4" />
          Chỉnh sửa
        </button>
        <button
          aria-label={`Lưu trữ ${battery.name}`}
          className={cautionButtonClassName}
          disabled={battery.archived}
          onClick={onArchive}
          title="Lưu trữ pin"
          type="button"
        >
          <Archive aria-hidden="true" className="size-4" />
          Lưu trữ
        </button>
      </div>
    </article>
  );
}

function Metric({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="border-b pb-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words font-semibold">{value}</dd>
    </div>
  );
}

function QueryError({ message, onRetry }: Readonly<{ message: string; onRetry(): void }>) {
  return (
    <div className="rounded-md border border-destructive/40 p-4" role="alert">
      <p className="font-medium">Không thể tải thông tin này</p>
      <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      <button className={cn(secondaryButtonClassName, 'mt-3')} onClick={onRetry} type="button">
        <RefreshCw aria-hidden="true" className="size-4" />
        Thử lại
      </button>
    </div>
  );
}
