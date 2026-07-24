import { Injectable, Optional } from '@nestjs/common';

import { CorrelationContextService } from '../context/correlation-context.service';
import { OperationalAlertService } from './operational-alert.service';
import { OperationalMetricsService } from './operational-metrics.service';
import { RuntimeErrorTrackerService } from './runtime-error-tracker.service';

export type ProviderRetryDecision = Readonly<{
  code: string;
  retryAfterMs?: number;
  retryable: boolean;
}>;
export type ProviderExecutionPolicy = Readonly<{
  baseDelayMs: number;
  maxAttempts: number;
  maxDelayMs: number;
  operation: string;
  provider: string;
  timeoutMs: number;
  totalBudgetMs: number;
}>;

export class ProviderExecutionTimeoutError extends Error {
  public constructor() {
    super('PROVIDER_EXECUTION_TIMEOUT');
    this.name = 'ProviderExecutionTimeoutError';
  }
}

function delay(durationMs: number, signal?: AbortSignal): Promise<void> {
  const abortError = (): Error =>
    signal?.reason instanceof Error
      ? signal.reason
      : new Error(String(signal?.reason ?? 'PROVIDER_REQUEST_ABORTED'));
  return new Promise((resolveDelay, rejectDelay) => {
    if (signal?.aborted) {
      rejectDelay(abortError());
      return;
    }
    const abort = (): void => {
      clearTimeout(timeout);
      rejectDelay(abortError());
    };
    const timeout = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolveDelay();
    }, durationMs);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

@Injectable()
export class ProviderExecutionService {
  public constructor(
    @Optional() private readonly metrics?: OperationalMetricsService,
    @Optional() private readonly errors?: RuntimeErrorTrackerService,
    @Optional() private readonly alerts?: OperationalAlertService,
    @Optional() private readonly correlationContext?: CorrelationContextService,
  ) {}

  public async execute<T>(
    policy: ProviderExecutionPolicy,
    operation: (signal: AbortSignal, attempt: number) => Promise<T>,
    classify: (error: unknown) => ProviderRetryDecision,
    callerSignal?: AbortSignal,
  ): Promise<T> {
    const startedAt = Date.now();
    let lastError: unknown;
    for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
      if (callerSignal?.aborted) throw callerSignal.reason ?? new Error('PROVIDER_REQUEST_ABORTED');
      const elapsed = Date.now() - startedAt;
      const remainingBudget = policy.totalBudgetMs - elapsed;
      if (remainingBudget <= 0) break;
      const controller = new AbortController();
      const abortCaller = (): void => controller.abort(callerSignal?.reason);
      callerSignal?.addEventListener('abort', abortCaller, { once: true });
      const attemptTimeoutMs = Math.min(policy.timeoutMs, remainingBudget);
      const timeout = setTimeout(
        () => controller.abort(new ProviderExecutionTimeoutError()),
        attemptTimeoutMs,
      );
      const attemptStartedAt = performance.now();
      try {
        const result = await operation(controller.signal, attempt);
        this.metrics?.increment('provider_requests_total', {
          operation: policy.operation,
          provider: policy.provider,
          result: 'success',
        });
        this.metrics?.observe('provider_duration_ms', performance.now() - attemptStartedAt, {
          operation: policy.operation,
          provider: policy.provider,
          result: 'success',
        });
        this.alerts?.resolve(`PROVIDER_${policy.provider}_${policy.operation}_OUTAGE`);
        return result;
      } catch (error: unknown) {
        lastError =
          controller.signal.aborted && !callerSignal?.aborted
            ? (controller.signal.reason ?? new ProviderExecutionTimeoutError())
            : error;
        const decision = classify(lastError);
        const canRetry =
          decision.retryable &&
          attempt < policy.maxAttempts &&
          Date.now() - startedAt < policy.totalBudgetMs &&
          !callerSignal?.aborted;
        this.metrics?.increment('provider_requests_total', {
          operation: policy.operation,
          provider: policy.provider,
          result: decision.code,
        });
        this.metrics?.observe('provider_duration_ms', performance.now() - attemptStartedAt, {
          operation: policy.operation,
          provider: policy.provider,
          result: canRetry ? 'retry' : 'failure',
        });
        if (!canRetry) {
          this.errors?.capture(lastError, {
            category: 'PROVIDER_EXHAUSTED',
            component: `${policy.provider}.${policy.operation}`,
            correlationId: this.correlationContext?.getCorrelationId(),
            errorCode: decision.code,
          });
          this.alerts?.open({
            code: `PROVIDER_${policy.provider}_${policy.operation}_OUTAGE`,
            component: policy.provider,
            runbookKey: 'provider-outage',
            severity: 'WARNING',
            summary: `${policy.provider} ${policy.operation} exhausted its retry budget.`,
          });
          throw lastError;
        }
        this.metrics?.increment('provider_retries_total', {
          operation: policy.operation,
          provider: policy.provider,
          result: decision.code,
        });
        const exponential = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (attempt - 1));
        const jittered = Math.round(exponential * (0.75 + Math.random() * 0.5));
        const retryDelay = Math.max(jittered, decision.retryAfterMs ?? 0);
        if (Date.now() - startedAt + retryDelay >= policy.totalBudgetMs) {
          throw lastError instanceof Error ? lastError : new Error('PROVIDER_EXECUTION_FAILED');
        }
        await delay(retryDelay, callerSignal);
      } finally {
        clearTimeout(timeout);
        callerSignal?.removeEventListener('abort', abortCaller);
      }
    }
    throw lastError instanceof Error ? lastError : new ProviderExecutionTimeoutError();
  }
}
