export type HealthCheckStatus = 'down' | 'up';
export type HealthStatus = 'error' | 'ok';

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
