import {
  BatteryCharging,
  ClipboardCheck,
  FileClock,
  Gauge,
  MapPinned,
  Plane,
  Route,
  ShieldCheck,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { LandingActions } from '@web/features/landing/components/landing-actions';
import { OperationalDisclaimer } from '@web/features/landing/components/operational-disclaimer';

export const metadata: Metadata = {
  title: 'Drone flight planning and risk assessment',
  description:
    'Build structured drone flight plans and review route, battery, restricted-zone, weather, terrain, and safety-rule context before flight.',
  openGraph: {
    description:
      'A planning and decision-support workspace for structured drone routes, operational findings, and traceable reports.',
    title: 'SkyRoute | Drone flight planning and risk assessment',
    type: 'website',
  },
};

const values = [
  {
    description:
      'Connect the selected drone and battery to a scheduled route, then calculate distance, duration, hover time, and reserve basis.',
    Icon: Route,
    title: 'Plan with operational context',
  },
  {
    description:
      'Review restricted-zone intersections, weather and terrain inputs, hard blockers, warnings, confidence, and readiness.',
    Icon: ShieldCheck,
    title: 'Understand each finding',
  },
  {
    description:
      'Keep route versions, provider snapshots, rule versions, input provenance, and historical reports available for review.',
    Icon: FileClock,
    title: 'Preserve decision history',
  },
  {
    description:
      'Record manual or CSV Flight Logs and compare predicted values with confirmed actual outcomes and quality status.',
    Icon: Gauge,
    title: 'Compare prediction with actuals',
  },
] as const;

const workflow = [
  [
    'Add aircraft context',
    'Register the drone, configuration, battery capacity, health, and cycle information.',
  ],
  [
    'Build the route',
    'Set Home Point, waypoints, speed, altitude, hover time, and planned schedule.',
  ],
  [
    'Run analysis',
    'Create a versioned snapshot and evaluate available route, provider, battery, and safety inputs.',
  ],
  [
    'Review the report',
    'Inspect blockers, warnings, confidence, provenance, and conditional readiness before deciding.',
  ],
  [
    'Record the flight',
    'Capture actual distance, time, and battery use without automatically trusting poor-quality logs.',
  ],
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        className="sr-only z-50 bg-background px-4 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        href="#main-content"
      >
        Skip to main content
      </a>
      <header className="absolute inset-x-0 top-0 z-20 border-b border-white/25 text-white">
        <nav
          aria-label="Public navigation"
          className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
        >
          <Link className="flex items-center gap-2 font-semibold" href="/">
            <Plane aria-hidden="true" className="size-5" />
            SkyRoute
          </Link>
          <div className="hidden items-center gap-5 text-sm md:flex">
            <a className="hover:underline" href="#capabilities">
              Capabilities
            </a>
            <a className="hover:underline" href="#workflow">
              Workflow
            </a>
            <a className="hover:underline" href="#responsibility">
              Responsibility
            </a>
          </div>
          <LandingActions compact inverse />
        </nav>
      </header>

      <main id="main-content">
        <section className="relative flex h-[calc(100svh-3rem)] min-h-96 max-h-[46rem] items-end overflow-hidden bg-slate-950 text-white">
          <Image
            alt="Aerial view of a coastal survey area with a drone in flight"
            className="object-cover object-center"
            fill
            priority
            sizes="100vw"
            src="/images/skyroute-hero-aerial.png"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-slate-950/55" />
          <div className="relative mx-auto w-full max-w-7xl px-4 pb-12 pt-28 sm:px-6 sm:pb-16 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-sm font-semibold uppercase text-blue-200">Drone flight planning</p>
              <h1 className="mt-3 text-4xl font-semibold sm:text-5xl lg:text-6xl">SkyRoute</h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-100 sm:text-xl">
                Plan drone flights with clearer route, battery, restricted-zone, weather, terrain,
                and safety-rule context.
              </p>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-200 sm:text-base">
                Build a structured route, review explainable findings, and preserve the data behind
                each pre-flight decision. SkyRoute supports the operator; it does not approve or
                control a flight.
              </p>
              <div className="mt-7">
                <LandingActions inverse />
              </div>
            </div>
          </div>
        </section>

        <section className="border-b" id="capabilities">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-primary">
                Operational context in one record
              </p>
              <h2 className="mt-2 text-3xl font-semibold">See what informed the plan</h2>
              <p className="mt-3 leading-7 text-muted-foreground">
                SkyRoute connects route design, aircraft inputs, external provider snapshots, and
                rule-based findings without presenting estimates as certainty.
              </p>
            </div>
            <div className="mt-10 grid border-y sm:grid-cols-2 lg:grid-cols-4">
              {values.map(({ description, Icon, title }) => (
                <article className="border-b p-5 sm:border-r lg:border-b-0" key={title}>
                  <Icon aria-hidden="true" className="size-5 text-primary" />
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b bg-card" id="workflow">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="grid gap-10 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <div>
                <p className="text-sm font-semibold text-primary">A traceable workflow</p>
                <h2 className="mt-2 text-3xl font-semibold">
                  From aircraft setup to actual flight
                </h2>
                <div className="mt-5 flex gap-3 text-muted-foreground">
                  <MapPinned aria-hidden="true" className="size-5 shrink-0" />
                  <p className="text-sm leading-6">
                    Analysis can end in a blocker or require another review. READY is never assumed.
                  </p>
                </div>
              </div>
              <ol className="grid gap-0 border-y">
                {workflow.map(([title, description], index) => (
                  <li
                    className="grid gap-3 border-b py-5 last:border-b-0 sm:grid-cols-[3rem_1fr]"
                    key={title}
                  >
                    <span className="font-mono text-sm text-primary">0{index + 1}</span>
                    <div>
                      <h3 className="font-semibold">{title}</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="border-b" id="responsibility">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:px-8">
            <OperationalDisclaimer />
            <div className="border-y py-5">
              <BatteryCharging aria-hidden="true" className="size-5 text-primary" />
              <h2 className="mt-4 text-xl font-semibold">Estimates remain estimates</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Battery, time, distance, weather, and terrain results depend on selected inputs and
                available provider data. Conditions and aircraft performance may differ in flight.
              </p>
              <ClipboardCheck aria-hidden="true" className="mt-6 size-5 text-primary" />
              <h3 className="mt-3 font-semibold">Operator checks still apply</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Verify current regulations, permissions, airspace notices, local restrictions, site
                hazards, and manufacturer procedures using appropriate authoritative sources.
              </p>
            </div>
          </div>
        </section>

        <section className="bg-slate-950 text-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-14 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold">Build the plan. Review the evidence.</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                Start with a drone and battery, then keep every route decision and analysis result
                traceable.
              </p>
            </div>
            <LandingActions inverse />
          </div>
        </section>
      </main>

      <footer className="border-t bg-background">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <p>SkyRoute | Drone flight planning and risk assessment support.</p>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-5">
            <a href="#capabilities">Capabilities</a>
            <a href="#workflow">Workflow</a>
            <a href="#responsibility">Responsibility</a>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
