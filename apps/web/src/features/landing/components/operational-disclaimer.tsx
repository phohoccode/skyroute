import { ShieldAlert } from 'lucide-react';

export function OperationalDisclaimer({ compact = false }: Readonly<{ compact?: boolean }>) {
  return (
    <aside
      aria-labelledby="operational-responsibility-heading"
      className="border-l-4 border-warning bg-warning/5 px-5 py-5 sm:px-6"
    >
      <div className="flex items-start gap-3">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
        <div>
          <h2
            className={compact ? 'text-base font-semibold' : 'text-xl font-semibold'}
            id="operational-responsibility-heading"
          >
            Planning support, not flight approval
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            SkyRoute is a decision-support tool. It does not provide legal advice, aviation
            authority approval, or a substitute for certified operational procedures. A READY result
            is conditional planning context, not a guarantee that a flight is safe or legal.
          </p>
          {!compact ? (
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              The operator remains responsible for checking current rules, airspace and NOTAM
              sources, weather, site conditions, aircraft and battery condition, and manufacturer
              guidance before every flight. Provider, rule, and restricted-zone data may be
              incomplete, delayed, or outdated. Actual battery use, duration, and conditions can
              differ from estimates.
            </p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
