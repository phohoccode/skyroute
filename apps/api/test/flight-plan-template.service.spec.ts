import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { FlightPlanTemplatesService } from '@api/modules/flight-plan-templates/flight-plan-templates.service';
import { FlightPlanTemplateNotFoundException } from '@api/modules/flight-plan-templates/flight-plan-template.exceptions';
import type { FlightPlanTemplateResponse } from '@api/modules/flight-plan-templates/dto/flight-plan-template.response';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-1', userId: 'owner-1' } as const;

describe('FlightPlanTemplatesService', () => {
  it('uses the stored snapshot and current plan inputs without copying runtime analysis data', async () => {
    const flightPlans = { createFromTemplate: vi.fn() };
    const service = new FlightPlanTemplatesService({} as DataSource, flightPlans as never);
    const snapshot = {
      id: 'template-1',
      sourceFlightPlanId: 'plan-1',
      name: 'Template',
      description: null,
      reservePercent: '25.00',
      waypointCount: 2,
      createdAt: new Date('2026-08-01T00:00:00.000Z'),
      updatedAt: new Date('2026-08-01T00:00:00.000Z'),
      waypoints: [
        {
          id: 'snapshot-waypoint-1',
          order: 0,
          latitude: 10,
          longitude: 106,
          altitudeMeters: '30.000',
          speedMps: '5.000',
          hoverSeconds: '0.00',
          type: 'HOME',
        },
        {
          id: 'snapshot-waypoint-2',
          order: 1,
          latitude: 10.1,
          longitude: 106.1,
          altitudeMeters: '40.000',
          speedMps: '6.000',
          hoverSeconds: '10.00',
          type: 'WAYPOINT',
        },
      ],
    } as FlightPlanTemplateResponse;
    vi.spyOn(service, 'getById').mockResolvedValue(snapshot);
    flightPlans.createFromTemplate.mockResolvedValue({ id: 'plan-2' });

    await service.use(principal, 'template-1', {
      name: 'Kế hoạch mới',
      userDroneId: 'drone-2',
      batteryId: 'battery-2',
      scheduledAt: '2030-01-01T10:00:00.000Z',
    });

    expect(flightPlans.createFromTemplate).toHaveBeenCalledWith(
      principal,
      'template-1',
      expect.objectContaining({
        batteryId: 'battery-2',
        reservePercent: 25,
        userDroneId: 'drone-2',
      }),
      [
        expect.objectContaining({ order: 0, type: 'HOME' }),
        expect.objectContaining({ order: 1, type: 'WAYPOINT' }),
      ],
    );
    const waypoints = flightPlans.createFromTemplate.mock.calls[0]?.[3] as readonly object[];
    expect(waypoints.every((waypoint) => !('id' in waypoint))).toBe(true);
  });

  it('masks cross-owner and deleted templates as not found', async () => {
    const andWhere = vi.fn().mockReturnThis();
    const query = {
      where: vi.fn().mockReturnThis(),
      andWhere,
      getOne: vi.fn().mockResolvedValue(null),
    };
    const manager = {
      getRepository: () => ({ createQueryBuilder: () => query }),
    } as unknown as EntityManager;
    const dataSource = {
      transaction: (work: (value: EntityManager) => unknown) => work(manager),
    } as DataSource;
    const service = new FlightPlanTemplatesService(dataSource, {} as never);

    await expect(service.getById(principal, '99')).rejects.toBeInstanceOf(
      FlightPlanTemplateNotFoundException,
    );
    expect(andWhere).toHaveBeenCalledWith('template.owner_id = :ownerId', {
      ownerId: 'owner-1',
    });
    expect(andWhere).toHaveBeenCalledWith('template.deleted_at IS NULL');
  });
});
