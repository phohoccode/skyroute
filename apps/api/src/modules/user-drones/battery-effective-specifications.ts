import type { Battery } from './entities/battery.entity';
import type { UserDrone } from './entities/user-drone.entity';

export type BatteryEffectiveSpecifications = Readonly<{
  capacity: Readonly<{
    effectiveMilliampHours: string;
    nominalMilliampHours: string;
    unit: 'mAh';
  }>;
  flightTimeBasis: Readonly<{
    effectiveMinutes: string;
    nominalMinutes: string;
    source: 'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';
    sourceLabel: string;
    unit: 'minutes';
  }>;
  formula: 'nominalValue × healthPercent ÷ 100';
  healthPercent: string;
}>;

function parseScaledDecimal(value: number | string, scale: number): bigint {
  const normalized = typeof value === 'number' ? value.toFixed(scale) : value;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(normalized);

  if (match === null) {
    throw new Error('Expected a non-negative decimal value');
  }

  const whole = match[1] ?? '0';
  const fraction = (match[2] ?? '').padEnd(scale, '0').slice(0, scale);

  return BigInt(`${whole}${fraction}`);
}

function formatScaledDecimal(value: bigint, scale: number): string {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  const digits = absolute.toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, -scale);
  const fraction = digits.slice(-scale);

  return `${sign}${whole}.${fraction}`;
}

function calculateEffectiveValue(nominalValue: number | string, healthPercent: string): string {
  const nominalScaled = parseScaledDecimal(nominalValue, 3);
  const healthScaled = parseScaledDecimal(healthPercent, 2);

  return formatScaledDecimal((nominalScaled * healthScaled) / 10_000n, 3);
}

function getFlightTimeBasis(userDrone: UserDrone): Readonly<{
  nominalMinutes: number | string;
  source: 'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';
  sourceLabel: string;
}> {
  if (userDrone.isCustomConfiguration) {
    if (userDrone.customSpecs === null) {
      throw new Error('Custom user drone is missing custom specifications');
    }

    return {
      nominalMinutes: userDrone.customSpecs.nominalFlightMinutes,
      source: 'USER_PROVIDED_CONFIGURATION',
      sourceLabel: 'User-provided configuration',
    };
  }

  if (userDrone.droneModel === null) {
    throw new Error('Standard user drone is missing its drone model');
  }

  return {
    nominalMinutes: userDrone.droneModel.nominalFlightMinutes,
    source: 'STANDARD_MODEL',
    sourceLabel: `${userDrone.droneModel.manufacturer} ${userDrone.droneModel.modelName} v${userDrone.droneModel.version}`,
  };
}

export function getBatteryEffectiveSpecifications(
  battery: Battery,
  userDrone: UserDrone,
): BatteryEffectiveSpecifications {
  const flightTime = getFlightTimeBasis(userDrone);

  return {
    healthPercent: battery.healthPercent,
    formula: 'nominalValue × healthPercent ÷ 100',
    capacity: {
      nominalMilliampHours: battery.capacity,
      effectiveMilliampHours: calculateEffectiveValue(battery.capacity, battery.healthPercent),
      unit: 'mAh',
    },
    flightTimeBasis: {
      nominalMinutes: formatScaledDecimal(parseScaledDecimal(flightTime.nominalMinutes, 3), 3),
      effectiveMinutes: calculateEffectiveValue(flightTime.nominalMinutes, battery.healthPercent),
      source: flightTime.source,
      sourceLabel: flightTime.sourceLabel,
      unit: 'minutes',
    },
  };
}
