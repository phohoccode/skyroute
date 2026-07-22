import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { FlightLogSecurityEvent } from '../entities/flight-log-security-event.entity';
import {
  type FlightLogScanStatus,
  FlightLogSecurityActorType,
  type FlightLogSecurityEventType,
} from '../entities/flight-log.enums';
import type { FlightLogSourceFile } from '../entities/flight-log-source-file.entity';

@Injectable()
export class FlightLogSecurityProvenanceService {
  public record(
    manager: EntityManager,
    input: Readonly<{
      actorType: FlightLogSecurityActorType;
      actorUserId: string | null;
      correlationId: string | null;
      eventType: FlightLogSecurityEventType;
      fromStatus: FlightLogScanStatus | null;
      source: FlightLogSourceFile;
      summary: Readonly<Record<string, unknown>>;
      toStatus: FlightLogScanStatus;
    }>,
  ): Promise<FlightLogSecurityEvent> {
    return manager.getRepository(FlightLogSecurityEvent).save(
      manager.getRepository(FlightLogSecurityEvent).create({
        actorType: input.actorType,
        actorUserId: input.actorUserId,
        correlationId: input.correlationId,
        eventType: input.eventType,
        flightLogId: input.source.flightLogId,
        fromStatus: input.fromStatus,
        ownerId: input.source.ownerId,
        sourceFileId: input.source.id,
        summary: input.summary,
        toStatus: input.toStatus,
      }),
    );
  }
}
