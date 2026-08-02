import type { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import type { PredictionReferenceSnapshot } from './entities/flight-log.entity';

export function createPredictionReferenceSnapshot(
  analysis: FlightAnalysis,
  batteryEstimate: AnalysisBatteryEstimate | null,
): PredictionReferenceSnapshot {
  return {
    analysisCompletedAt: analysis.completedAt?.toISOString() ?? null,
    analysisId: analysis.id,
    batteryFormulaVersion: batteryEstimate?.formulaVersion ?? null,
    inputHash: analysis.inputHash,
    predictedBatteryConsumptionPercent:
      batteryEstimate?.expectedConsumptionFraction === null ||
      batteryEstimate?.expectedConsumptionFraction === undefined
        ? null
        : String(Number(batteryEstimate.expectedConsumptionFraction) * 100),
    predictedBatteryRemainingPercent:
      batteryEstimate?.expectedFinalRemainingFraction === null ||
      batteryEstimate?.expectedFinalRemainingFraction === undefined
        ? null
        : String(Number(batteryEstimate.expectedFinalRemainingFraction) * 100),
    predictedDistanceMeters: String(analysis.inputSnapshot.calculation.kpis.totalDistanceMeters),
    predictedDurationSeconds: String(analysis.inputSnapshot.calculation.kpis.totalMissionSeconds),
    routeVersion: analysis.routeVersion,
    ruleVersion: analysis.ruleVersion,
    version: 'flight-log-prediction-mvp-v1',
  };
}

export function hasComparablePrediction(snapshot: PredictionReferenceSnapshot): boolean {
  return [
    snapshot.predictedDistanceMeters,
    snapshot.predictedDurationSeconds,
    snapshot.predictedBatteryConsumptionPercent,
    snapshot.predictedBatteryRemainingPercent,
  ].every((value) => value !== null && Number.isFinite(Number(value)));
}
