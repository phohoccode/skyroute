export type HealthCheckStatus = 'down' | 'up';
export type HealthStatus = 'error' | 'ok';
export type OperationalHealthStatus = 'DEGRADED' | 'DOWN' | 'UNKNOWN' | 'UP';

export type DependencyHealth = Readonly<{
  status: HealthCheckStatus;
}>;

export type HealthResponse = Readonly<{
  status: HealthStatus;
  timestamp: string;
  checks: Readonly<{
    api: Readonly<{ status: 'up' }>;
    database: DependencyHealth;
    redis: DependencyHealth;
  }>;
}>;

export type OperationalHealthComponent = Readonly<{
  code: string;
  key: string;
  lastFailureAt: string | null;
  lastSuccessAt: string | null;
  latencyMs: number | null;
  message: string;
  required: boolean;
  status: OperationalHealthStatus;
}>;

export type LivenessResponse = Readonly<{
  status: 'UP';
  timestamp: string;
}>;

export type ReadinessResponse = Readonly<{
  components: readonly OperationalHealthComponent[];
  status: 'NOT_READY' | 'READY';
  timestamp: string;
}>;
