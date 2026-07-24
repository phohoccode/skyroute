import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { redactSensitiveText } from '../logging/structured-logger.service';

export type RuntimeErrorSeverity = 'ERROR' | 'WARNING';
export type RuntimeErrorGroup = Readonly<{
  category: string;
  component: string;
  correlationId: string | null;
  count: number;
  errorCode: string;
  fingerprint: string;
  firstSeenAt: string;
  lastSeenAt: string;
  severity: RuntimeErrorSeverity;
}>;

const maximumGroups = 200;

@Injectable()
export class RuntimeErrorTrackerService {
  private readonly groups = new Map<string, RuntimeErrorGroup>();

  public capture(
    error: unknown,
    context: Readonly<{
      category: string;
      component: string;
      correlationId?: string | null;
      errorCode: string;
      severity?: RuntimeErrorSeverity;
    }>,
  ): RuntimeErrorGroup {
    const errorType = error instanceof Error ? error.name : typeof error;
    const fingerprint = createHash('sha256')
      .update(`${context.errorCode}|${context.category}|${context.component}|${errorType}`)
      .digest('hex')
      .slice(0, 24);
    const now = new Date().toISOString();
    const current = this.groups.get(fingerprint);
    const group = {
      category: redactSensitiveText(context.category).slice(0, 80),
      component: redactSensitiveText(context.component).slice(0, 100),
      correlationId: context.correlationId ?? null,
      count: (current?.count ?? 0) + 1,
      errorCode: redactSensitiveText(context.errorCode).slice(0, 100),
      fingerprint,
      firstSeenAt: current?.firstSeenAt ?? now,
      lastSeenAt: now,
      severity: context.severity ?? 'ERROR',
    } as const;
    this.groups.set(fingerprint, group);
    while (this.groups.size > maximumGroups) {
      const oldest = this.groups.keys().next().value;
      if (oldest === undefined) break;
      this.groups.delete(oldest);
    }
    return group;
  }

  public recent(): readonly RuntimeErrorGroup[] {
    return [...this.groups.values()].toSorted((left, right) =>
      right.lastSeenAt.localeCompare(left.lastSeenAt),
    );
  }

  public reset(): void {
    this.groups.clear();
  }
}
