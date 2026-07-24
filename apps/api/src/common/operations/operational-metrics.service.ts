import { Injectable } from '@nestjs/common';

export type MetricLabels = Readonly<Record<string, string>>;
export type MetricPoint = Readonly<{
  count: number;
  labels: MetricLabels;
  maximum: number;
  name: string;
  total: number;
}>;

const allowedLabelKeys = new Set([
  'cacheDomain',
  'errorCategory',
  'jobName',
  'method',
  'operation',
  'provider',
  'queue',
  'result',
  'route',
  'statusClass',
]);
const forbiddenValuePattern =
  /@|bearer(?:\s|%20)+|(?:token|password|secret|credential)(?:\s|%20)*(?::|=|%3a|%3d)|\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|\b[A-Za-z0-9_-]{48,}\b|[0-9a-f]{8}-[0-9a-f-]{27,}|\b\d{6,}\b/i;

function canonicalLabels(labels: MetricLabels): string {
  for (const [key, value] of Object.entries(labels)) {
    if (!allowedLabelKeys.has(key)) throw new Error(`Metric label is not allowlisted: ${key}`);
    if (value.length === 0 || value.length > 100 || forbiddenValuePattern.test(value)) {
      throw new Error(`Metric label value is unsafe: ${key}`);
    }
  }
  return JSON.stringify(
    Object.entries(labels).toSorted(([left], [right]) => left.localeCompare(right)),
  );
}

@Injectable()
export class OperationalMetricsService {
  private readonly points = new Map<string, MetricPoint>();

  public increment(name: string, labels: MetricLabels = {}, amount = 1): void {
    this.observe(name, amount, labels);
  }

  public observe(name: string, value: number, labels: MetricLabels = {}): void {
    if (!Number.isFinite(value) || value < 0)
      throw new Error('Metric value must be finite and non-negative');
    const labelKey = canonicalLabels(labels);
    const key = `${name}:${labelKey}`;
    const current = this.points.get(key);
    this.points.set(key, {
      count: (current?.count ?? 0) + 1,
      labels: Object.freeze({ ...labels }),
      maximum: Math.max(current?.maximum ?? 0, value),
      name,
      total: (current?.total ?? 0) + value,
    });
  }

  public setGauge(name: string, value: number, labels: MetricLabels = {}): void {
    if (!Number.isFinite(value) || value < 0)
      throw new Error('Metric value must be finite and non-negative');
    const labelKey = canonicalLabels(labels);
    this.points.set(`${name}:${labelKey}`, {
      count: 1,
      labels: Object.freeze({ ...labels }),
      maximum: value,
      name,
      total: value,
    });
  }

  public snapshot(): readonly MetricPoint[] {
    return [...this.points.values()].toSorted(
      (left, right) =>
        left.name.localeCompare(right.name) ||
        JSON.stringify(left.labels).localeCompare(JSON.stringify(right.labels)),
    );
  }

  public reset(): void {
    this.points.clear();
  }
}
