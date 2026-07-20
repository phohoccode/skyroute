import { Injectable } from '@nestjs/common';
import { Observable } from 'rxjs';

import {
  type AnalysisEventType,
  isTerminalAnalysisStatus,
  type PublishedAnalysisEvent,
} from '@api/common/analysis-events/analysis-event.contract';
import { AnalysisEventBusService } from '@api/common/analysis-events/analysis-event-bus.service';
import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';

import { AnalysisReadService } from './analysis-read.service';

function typeFor(status: string, outdated: boolean): AnalysisEventType {
  if (outdated) return 'analysis.outdated';
  if (status === 'COMPLETED') return 'analysis.completed';
  if (status === 'FAILED') return 'analysis.failed';
  return 'analysis.progress';
}

@Injectable()
export class AnalysisEventsService {
  public constructor(
    private readonly bus: AnalysisEventBusService,
    private readonly reads: AnalysisReadService,
  ) {}

  public stream(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Observable<PublishedAnalysisEvent> {
    return new Observable<PublishedAnalysisEvent>((subscriber) => {
      let unsubscribe: (() => Promise<void>) | undefined;
      let closed = false;
      const emit = (event: PublishedAnalysisEvent): void => {
        if (closed) return;
        subscriber.next(event);
        if (isTerminalAnalysisStatus(event.payload.status)) {
          closed = true;
          subscriber.complete();
          void unsubscribe?.();
        }
      };
      void (async () => {
        const snapshot = await this.reads.getOwnedForStream(principal, analysisId);
        emit({
          payload: snapshot,
          type: snapshot.outdated ? 'analysis.outdated' : 'analysis.snapshot',
        });
        if (closed) return;
        try {
          unsubscribe = await this.bus.subscribe(analysisId, emit);
        } catch {
          // The client receives the authoritative initial snapshot and falls back to polling.
          subscriber.complete();
        }
      })().catch((error: unknown) => subscriber.error(error));
      return () => {
        closed = true;
        void unsubscribe?.();
      };
    });
  }

  public async publishCurrent(analysisId: string): Promise<void> {
    const payload = await this.reads.getForPublication(analysisId);
    if (payload === null) return;
    await this.bus.publish({ payload, type: typeFor(payload.status, payload.outdated) });
  }
}
