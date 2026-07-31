import { describe, expect, it, vi } from 'vitest';
import type { Queue } from 'bullmq';

import { AnalysisQueueUnavailableException } from '@api/modules/analyses/analysis.exceptions';
import type { AnalysisJobPayload } from '@api/modules/analyses/analysis-job.contract';
import { AnalysisQueueService } from '@api/modules/analyses/analysis-queue.service';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

const queueConfig = {
  attempts: 3,
  backoffMs: 1_000,
  completedRetentionCount: 1_000,
  failedRetentionCount: 1_000,
  prefix: 'test-analysis',
  workerConcurrency: 1,
  workerEnabled: true,
} as const;

function analysis(): FlightAnalysis {
  return {
    flightPlanId: '97',
    id: '5',
    inputHash: 'a'.repeat(64),
    jobId: `analysis-5-${'a'.repeat(32)}`,
    routeVersion: 1,
  } as FlightAnalysis;
}

function createService(add: ReturnType<typeof vi.fn>): AnalysisQueueService {
  const service = new AnalysisQueueService({ host: '127.0.0.1', port: 6379 }, queueConfig);
  (service as unknown as { queue: Queue<AnalysisJobPayload> }).queue = {
    add,
  } as unknown as Queue<AnalysisJobPayload>;
  return service;
}

describe('AnalysisQueueService', () => {
  it('rejects submissions when no analysis worker is registered', async () => {
    const add = vi.fn();
    const service = createService(add);

    await expect(service.enqueue(analysis(), '12', null)).rejects.toBeInstanceOf(
      AnalysisQueueUnavailableException,
    );
    expect(add).not.toHaveBeenCalled();
  });

  it('awaits enqueue and accepts only a job carrying the current immutable payload', async () => {
    const add = vi.fn((name: string, payload: AnalysisJobPayload) =>
      Promise.resolve({ data: payload, name }),
    );
    const service = createService(add);
    service.setWorkerRegistered(true);

    await expect(service.enqueue(analysis(), '12', 'correlation-1')).resolves.toBeUndefined();
    expect(add).toHaveBeenCalledOnce();
    expect(add.mock.calls[0]?.[1]).toMatchObject({
      analysisId: '5',
      flightPlanId: '97',
      inputHash: 'a'.repeat(64),
      ownerId: '12',
    });
  });

  it('fails closed when BullMQ returns a retained job for a different analysis payload', async () => {
    const add = vi.fn((_name: string, payload: AnalysisJobPayload) =>
      Promise.resolve({
        data: { ...payload, flightPlanId: '4', inputHash: 'b'.repeat(64) },
        name: 'execute-foundation-v1',
      }),
    );
    const service = createService(add);
    service.setWorkerRegistered(true);

    await expect(service.enqueue(analysis(), '12', null)).rejects.toBeInstanceOf(
      AnalysisQueueUnavailableException,
    );
  });
});
