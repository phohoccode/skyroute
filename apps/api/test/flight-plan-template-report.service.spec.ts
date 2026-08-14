import { ConflictException } from '@nestjs/common';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { FlightPlanTemplateReportService } from '@api/modules/flight-plan-templates/flight-plan-template-report.service';
import {
  FlightPlanTemplateReportReason,
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateReportTargetType,
  FlightPlanTemplateStatus,
} from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateReport } from '@api/modules/flight-plan-templates/entities/flight-plan-template-report.entity';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-2', userId: 'user-2' } as const;

function templateHarness(ownerId = 'owner-1', saveError?: unknown) {
  const now = new Date('2026-08-14T00:00:00.000Z');
  const save = vi.fn((report: FlightPlanTemplateReport) =>
    saveError === undefined
      ? Promise.resolve({ ...report, createdAt: now, id: 'report-1' })
      : Promise.reject(
          saveError instanceof Error ? saveError : new Error('Report persistence failed'),
        ),
  );
  const reportRepository = {
    create: vi.fn((value: object) => value as FlightPlanTemplateReport),
    save,
  };
  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === FlightPlanTemplate) {
        return {
          findOne: vi.fn().mockResolvedValue({
            currentVersionId: 'version-1',
            id: 'template-1',
            ownerId,
            status: FlightPlanTemplateStatus.PUBLISHED,
            updatedAt: now,
          }),
        };
      }
      if (entity === FlightPlanTemplateReport) return reportRepository;
      throw new Error('Unexpected repository');
    }),
  } as unknown as EntityManager;
  const dataSource = {
    transaction: (work: (value: EntityManager) => unknown) => work(manager),
  } as DataSource;
  return { save, service: new FlightPlanTemplateReportService(dataSource) };
}

describe('FlightPlanTemplateReportService', () => {
  it('creates an OPEN template report from server-derived target context', async () => {
    const { save, service } = templateHarness();
    await expect(
      service.reportTemplate(principal, 'template-1', {
        details: 'Evidence',
        reason: FlightPlanTemplateReportReason.PRIVACY,
      }),
    ).resolves.toEqual({
      createdAt: new Date('2026-08-14T00:00:00.000Z'),
      id: 'report-1',
      status: FlightPlanTemplateReportStatus.OPEN,
    });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        reporterUserId: 'user-2',
        targetId: 'template-1',
        targetType: FlightPlanTemplateReportTargetType.TEMPLATE,
      }),
    );
    expect(JSON.stringify(save.mock.calls)).not.toMatch(/email|token|password/i);
  });

  it('blocks self-report and maps concurrent duplicate OPEN reports to a domain conflict', async () => {
    await expect(
      templateHarness('user-2').service.reportTemplate(principal, 'template-1', {
        reason: FlightPlanTemplateReportReason.SPAM,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    const duplicate = new QueryFailedError(
      'INSERT',
      [],
      Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' }),
    );
    await expect(
      templateHarness('owner-1', duplicate).service.reportTemplate(principal, 'template-1', {
        reason: FlightPlanTemplateReportReason.SPAM,
      }),
    ).rejects.toMatchObject({ response: { code: 'FLIGHT_PLAN_TEMPLATE_REPORT_ALREADY_OPEN' } });
  });
});
