import type { Metadata } from 'next';

import { FlightPlanWizard } from '@web/features/flight-plans/components/flight-plan-wizard';

export const metadata: Metadata = { title: 'Chỉnh sửa kế hoạch bay' };

export default async function FlightPlanDetailPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  const { id } = await params;
  const query = await searchParams;
  const asNumber = (value: string | string[] | undefined): number | undefined => {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
    const parsed = Number(value);

    return Number.isSafeInteger(parsed) ? parsed : undefined;
  };

  return (
    <FlightPlanWizard
      focus={{
        segmentIndex: asNumber(query.focusSegmentIndex),
        timelineKey:
          typeof query.focusTimelineKey === 'string' ? query.focusTimelineKey : undefined,
        waypointOrder: asNumber(query.focusWaypointOrder),
      }}
      mode="edit"
      planId={id}
    />
  );
}
