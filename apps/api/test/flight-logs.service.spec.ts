import { describe, expect, it, vi } from 'vitest';

import { FlightAnalysisStatus } from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import {
  FlightLogProcessingStatus,
  FlightLogQualitySource,
  FlightLogQualityStatus,
  FlightLogScanStatus,
  FlightLogSourceType,
  PredictionSelectionSource,
} from '@api/modules/flight-logs/entities/flight-log.enums';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';
import { PredictionMetric } from '@api/modules/flight-logs/entities/prediction-metric.entity';
import {
  FlightLogsService,
  resolveScanAssurance,
} from '@api/modules/flight-logs/flight-logs.service';
import { UserRole } from '@api/modules/users/entities/user.enums';

function queryResult<T>(result: T) {
  const query = {
    andWhere: () => query,
    getOne: () => Promise.resolve(result),
    innerJoin: () => query,
    leftJoinAndSelect: () => query,
    setLock: () => query,
    where: () => query,
  };
  return query;
}

describe('FlightLogsService analysis linking', () => {
  it('maps persisted scan provenance to a presentation-neutral assurance', () => {
    expect(resolveScanAssurance(FlightLogScanStatus.CLEAN, 'CLAMAV')).toBe('LIVE_ANTIVIRUS');
    expect(resolveScanAssurance(FlightLogScanStatus.CLEAN, 'DETERMINISTIC_TEST')).toBe(
      'TEST_SCANNER',
    );
    expect(resolveScanAssurance(FlightLogScanStatus.LEGACY_TRUSTED, null)).toBe('LEGACY_TRUSTED');
    expect(resolveScanAssurance(FlightLogScanStatus.SCAN_FAILED, 'CLAMAV')).toBe('UNAVAILABLE');
  });

  it('relinks an incomplete CSV log without replacing actual, scan, or processing data', async () => {
    const plan = Object.assign(new FlightPlan(), {
      id: '7',
      name: 'Harbor survey',
      ownerId: '9',
      routeVersion: 3,
    });
    const sourceFile = {
      scanCompletedAt: new Date('2030-01-02T10:00:00.000Z'),
      scanReasonCode: 'MALWARE_NOT_DETECTED',
      scanStartedAt: new Date('2030-01-02T09:59:00.000Z'),
      scanStatus: FlightLogScanStatus.CLEAN,
    };
    const processingRun = {
      completedAt: new Date('2030-01-02T10:01:00.000Z'),
      failureCode: null,
      revision: 1,
      startedAt: new Date('2030-01-02T10:00:01.000Z'),
      status: FlightLogProcessingStatus.COMPLETED,
      summary: { rowsNormalized: 4 },
    };
    const log = Object.assign(new FlightLog(), {
      actualBatteryConsumedPercent: '20.00',
      actualBatteryEndPercent: '80.00',
      actualBatteryStartPercent: '100.00',
      actualDistanceMeters: '1200.000',
      actualDurationSeconds: '300.000',
      analysisId: null,
      createdAt: new Date('2030-01-02T09:58:00.000Z'),
      endedAt: new Date('2030-01-02T10:05:00.000Z'),
      flightPlan: plan,
      flightPlanId: plan.id,
      id: '12',
      notes: null,
      predictionSelectionSource: PredictionSelectionSource.NONE,
      predictionSnapshot: null,
      processingRuns: [processingRun],
      qualityNotes: null,
      qualityReasonCode: 'MISSING_ANALYSIS',
      qualitySource: FlightLogQualitySource.SYSTEM,
      qualityStatus: FlightLogQualityStatus.INCOMPLETE,
      qualityUpdatedAt: new Date('2030-01-02T10:01:00.000Z'),
      sourceFiles: [sourceFile],
      sourceType: FlightLogSourceType.CSV_UPLOAD,
      startedAt: new Date('2030-01-02T10:00:00.000Z'),
      title: 'Imported harbor flight',
      updatedAt: new Date('2030-01-02T10:01:00.000Z'),
      validationSummary: { rowsNormalized: 4 },
    });
    const analysis = Object.assign(new FlightAnalysis(), {
      completedAt: new Date('2030-01-01T12:00:00.000Z'),
      flightPlanId: plan.id,
      id: '15',
      inputHash: 'a'.repeat(64),
      inputSnapshot: {
        calculation: { kpis: { totalDistanceMeters: 1_150, totalMissionSeconds: 290 } },
      },
      routeVersion: plan.routeVersion,
      ruleVersion: 'safety-rule-mvp-v1',
      status: FlightAnalysisStatus.COMPLETED,
    });
    const batteryEstimate = Object.assign(new AnalysisBatteryEstimate(), {
      expectedConsumptionFraction: '0.18',
      expectedFinalRemainingFraction: '0.82',
      flightAnalysisId: analysis.id,
      formulaVersion: 'battery-formula-mvp-v1',
    });
    const save = vi.fn((value: FlightLog) => Promise.resolve(value));
    const upsert = vi.fn().mockResolvedValue(undefined);
    const manager = {
      getRepository(entity: unknown) {
        if (entity === FlightLog) return { createQueryBuilder: () => queryResult(log), save };
        if (entity === FlightAnalysis) return { createQueryBuilder: () => queryResult(analysis) };
        if (entity === AnalysisBatteryEstimate)
          return { findOne: () => Promise.resolve(batteryEstimate) };
        if (entity === PredictionMetric) return { upsert };
        throw new Error('Unexpected repository');
      },
    };
    const dataSource = {
      transaction: <T>(work: (entityManager: typeof manager) => Promise<T>) => work(manager),
    };
    const service = new FlightLogsService(dataSource as never);

    await service.update(
      { role: UserRole.USER, sessionId: 'session-1', userId: plan.ownerId },
      log.id,
      { analysisId: analysis.id, flightPlanId: plan.id },
    );

    expect(log).toMatchObject({
      actualBatteryConsumedPercent: '20.00',
      actualBatteryEndPercent: '80.00',
      actualBatteryStartPercent: '100.00',
      actualDistanceMeters: '1200.000',
      actualDurationSeconds: '300.000',
      analysisId: analysis.id,
      predictionSelectionSource: PredictionSelectionSource.EXPLICIT,
    });
    const predictionSnapshot = (log as FlightLog).predictionSnapshot;
    expect(predictionSnapshot?.analysisId).toBe(analysis.id);
    expect(predictionSnapshot?.predictedDistanceMeters).toBe('1150');
    expect(predictionSnapshot?.routeVersion).toBe(plan.routeVersion);
    expect(log.sourceFiles[0]).toBe(sourceFile);
    expect(log.processingRuns[0]).toBe(processingRun);
    expect(log.validationSummary).toMatchObject({
      mappingHistory: [
        expect.objectContaining({
          actorUserId: plan.ownerId,
          from: { analysisId: null, flightPlanId: plan.id },
          to: { analysisId: analysis.id, flightPlanId: plan.id },
        }),
      ],
      rowsNormalized: 4,
    });
    expect(save).toHaveBeenCalledWith(log);
    expect(upsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          actualValue: '1200',
          analysisId: analysis.id,
          predictedValue: '1150',
        }),
      ]),
      ['flightLogId', 'metricCode', 'calculationVersion'],
    );
  });
});
