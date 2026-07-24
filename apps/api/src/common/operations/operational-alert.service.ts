import { Injectable } from '@nestjs/common';

export type OperationalAlertSeverity = 'CRITICAL' | 'INFO' | 'WARNING';
export type OperationalAlertState = 'ACTIVE' | 'RESOLVED';
export type OperationalAlert = Readonly<{
  code: string;
  component: string;
  firstSeenAt: string;
  lastSeenAt: string;
  occurrenceCount: number;
  resolvedAt: string | null;
  runbookKey: string;
  severity: OperationalAlertSeverity;
  state: OperationalAlertState;
  summary: string;
}>;

@Injectable()
export class OperationalAlertService {
  private readonly alerts = new Map<string, OperationalAlert>();

  public open(
    input: Readonly<
      Omit<
        OperationalAlert,
        'firstSeenAt' | 'lastSeenAt' | 'occurrenceCount' | 'resolvedAt' | 'state'
      >
    >,
  ): OperationalAlert {
    const now = new Date().toISOString();
    const current = this.alerts.get(input.code);
    const alert = {
      ...input,
      firstSeenAt: current?.firstSeenAt ?? now,
      lastSeenAt: now,
      occurrenceCount: (current?.occurrenceCount ?? 0) + 1,
      resolvedAt: null,
      state: 'ACTIVE',
    } as const;
    this.alerts.set(input.code, alert);
    return alert;
  }

  public resolve(code: string): OperationalAlert | null {
    const current = this.alerts.get(code);
    if (current === undefined || current.state === 'RESOLVED') return current ?? null;
    const now = new Date().toISOString();
    const resolved = { ...current, lastSeenAt: now, resolvedAt: now, state: 'RESOLVED' } as const;
    this.alerts.set(code, resolved);
    return resolved;
  }

  public list(): readonly OperationalAlert[] {
    return [...this.alerts.values()].toSorted(
      (left, right) =>
        Number(right.state === 'ACTIVE') - Number(left.state === 'ACTIVE') ||
        right.lastSeenAt.localeCompare(left.lastSeenAt),
    );
  }

  public reset(): void {
    this.alerts.clear();
  }
}
