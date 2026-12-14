'use client';
import { localShort, localTime, TZ_LABEL } from '@/lib/time';
import type { SimControl, Snapshot } from '@/lib/types';
import { NODE_POSITIONS } from '@beluga/core';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Alerts } from './Alerts';
import { LiveQR } from './LiveQR';
import { RouteMap } from './RouteMap';
import { SatellitePanel } from './SatellitePanel';
import { SimPanel } from './SimPanel';
import { NODE_COLORS, TempChart } from './TempChart';

const Container3D = dynamic(() => import('./Container3D'), {
  ssr: false,
  loading: () => <div className="h-[300px] md:h-[340px]" />,
});

const BAND_STYLE: Record<string, string> = {
  Good: 'text-ok',
  Watch: 'text-warn',
  'At risk': 'text-orange-400',
  Reject: 'text-bad',
};
const EVENT_ICON: Record<string, string> = {
  door_open: '🚪',
  agreement: '✍️',
  escrow_locked: '🔒',
  handover: '🤝',
  handover_anchored: '⚓',
  summary_requested: '📋',
  summary_signed: '🖊️',
  escrow_settled: '💸',
  excursion_start: '🔥',
  excursion_end: '❄️',
  sensor_disagreement: '⚠️',
  sensors_agree: '✅',
  chain_break: '⛓️',
  gap: '🔌',
  bad_signature: '✖️',
  key_changed: '🔑',
  alert: '🔔',
};

export function Dashboard({
  container,
  operator = false,
}: {
  container: string;
  operator?: boolean;
}) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [control, setControl] = useState<SimControl | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [s, c] = await Promise.all([
          fetch(`/api/containers/${container}`, { cache: 'no-store' }).then((r) => r.json()),
          fetch(`/api/sim/control?container=${container}`, { cache: 'no-store' }).then((r) =>
            r.json()
          ),
        ]);
        if (alive) {
          setSnap(s);
          setControl(c);
        }
      } catch {
        /* retry next tick */
      }
    };
    load();
    const id = setInterval(load, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [container]);

  const latest = snap?.trusted.at(-1);
  const lastReading = snap?.readings.at(-1);

  return (
    <main className="mx-auto w-full max-w-[96rem] px-4 lg:px-8 py-6 md:py-8 space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl md:text-4xl">
            Container <span className="text-ice">{container}</span>
          </h1>
          <p className="text-slate-300">
            {snap?.agreed ? snap.agreed.product : 'Frozen yellowfin tuna'},{' '}
            {snap?.agreed?.route ?? 'Colombo to Rotterdam'}. Must stay at or below{' '}
            {snap?.limitC ?? -18} °C.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <span
            className={`h-2.5 w-2.5 rounded-full ${control?.offline ? 'bg-warn' : 'bg-ok motion-safe:animate-pulse'}`}
          />
          {control?.offline
            ? 'At sea with no signal: the sensors keep every reading and send them at the next port'
            : 'Live'}
        </div>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <TempHero
          value={latest?.value ?? null}
          limit={snap?.limitC ?? -18}
          agreeing={latest?.agreeing.length ?? 0}
          status={latest?.status ?? null}
        />
        <Stat
          label="Cargo condition"
          value={snap?.risk.band ?? '–'}
          tone={BAND_STYLE[snap?.risk.band ?? 'Good']}
          sub={
            snap?.risk.degreeMinutes
              ? `Too warm for ${Math.round(snap.risk.minutesAbove / 60)} h so far`
              : 'Never too warm so far'
          }
          proof={`${snap?.risk.degreeMinutes ?? 0} degree-minutes over the limit`}
        />
        <Stat
          label="Shelf life left (estimate)"
          value={`${snap?.shelf.daysLeftAtMinus18 ?? 365} days`}
          tone={snap?.shelf.extraLossDays ? 'text-warn' : 'text-foreground'}
          sub={
            snap?.shelf.extraLossDays
              ? `${snap.shelf.extraLossDays} days lost to warming. Seller would get ${snap.risk.payoutPct}%`
              : `Seller would get ${snap?.risk.payoutPct ?? 100}% of the payment`
          }
        />
        <Stat
          label="Readings checked"
          value={`${snap?.totals.sigOk ?? 0} of ${snap?.totals.readings ?? 0}`}
          tone="text-ok"
          sub={
            snap && snap.totals.sigOk === snap.totals.readings
              ? 'None altered or missing'
              : 'Some failed the check: see the log'
          }
          proof={`${snap?.totals.attestOk ?? 0} peer countersignatures`}
        />
      </section>

      {snap ? <Alerts alerts={snap.alerts} /> : null}
      {snap?.satellite &&
      control?.offline &&
      (!lastReading || snap.satellite.last.t > lastReading.ts) ? (
        <SatellitePanel sat={snap.satellite} limitC={snap.limitC} />
      ) : null}

      <section className="grid lg:grid-cols-3 gap-5 [&>*]:min-w-0">
        <div className="panel p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-2">
            <h2>Temperature over time</h2>
            <div className="hidden sm:flex gap-3 text-xs text-slate-400">
              {Object.entries(NODE_COLORS).map(([n, c]) => (
                <span key={n} className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ background: c }} />
                  Sensor {n}
                </span>
              ))}
              <span className="flex items-center gap-1">
                <span className="h-0.5 w-3 bg-foreground" />
                Agreed value
              </span>
            </div>
          </div>
          {snap ? <TempChart snap={snap} /> : <div className="h-[260px]" />}
          <p className="text-xs text-slate-500 mt-1">
            {lastReading ? `Last reading ${localTime(lastReading.ts)} ${TZ_LABEL}` : ''}
            {lastReading ? (
              <span className="proof">
                {' '}
                at {lastReading.lat?.toFixed(2)}, {lastReading.lon?.toFixed(2)}
              </span>
            ) : null}
          </p>
        </div>

        <div className="panel p-4">
          <h2 className="mb-1">Sensors in the container</h2>
          <p className="text-xs text-slate-400 mb-3">
            Three sensors check each other. If one is wrong or tampered with, the other two outvote
            it.
          </p>
          <ul className="space-y-2">
            {['A', 'B', 'C'].map((n) => {
              const p = snap?.perNode.find((x) => x.node === n);
              const outlier = latest?.outliers.includes(n);
              const stale = p && latest && p.seq < latest.seq - 1;
              return (
                <li
                  key={n}
                  className="rounded-lg border border-line bg-deep/60 p-3 flex items-center gap-3"
                >
                  <span
                    className="h-8 w-8 rounded-full grid place-items-center text-sm font-semibold text-background"
                    style={{ background: NODE_COLORS[n] }}
                  >
                    {n}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="num text-lg">{p ? `${p.t_air.toFixed(1)} °C` : '–'}</span>
                      {stale ? (
                        <Badge tone="bad">Silent</Badge>
                      ) : outlier ? (
                        <Badge tone="bad">Outvoted</Badge>
                      ) : p ? (
                        <Badge tone="ok">Agrees</Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {NODE_POSITIONS[n as 'A' | 'B' | 'C']}
                      {p
                        ? p.sig_ok && p.chain_ok
                          ? ', reading checked'
                          : ', reading FAILED the check'
                        : ', no data yet'}
                    </p>
                    <p className="proof text-[0.65rem] text-slate-500 truncate">
                      {p
                        ? `sig ${p.sig_ok ? '✓' : '✗'}, chain ${p.chain_ok ? '✓' : '✗'}, ${p.attested}/2 countersigned, case ${p.case_c.toFixed(0)} °C, key `
                        : ''}
                      <span className="hash">
                        {snap?.nodes.find((x) => x.node === n)?.pubkey.slice(0, 16)}…
                      </span>
                    </p>
                  </div>
                </li>
              );
            })}
            {snap?.reefer.map((r) => {
              const own = r.return_c ?? r.supply_c;
              const diff =
                own != null && latest?.value != null ? Math.abs(own - latest.value) : null;
              const logger = r.source.startsWith('logger:');
              return (
                <li
                  key={r.source}
                  className="rounded-lg border border-dashed border-line p-3 flex items-center gap-3"
                >
                  <span className="h-8 w-8 rounded-full grid place-items-center text-xs font-semibold border border-line text-slate-300">
                    {logger ? 'LOG' : 'RU'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="num text-lg">
                        {own != null ? `${own.toFixed(1)} °C` : '–'}
                      </span>
                      {r.alarms.length ? (
                        <Badge tone="bad">Alarm</Badge>
                      ) : diff != null && diff > 3 ? (
                        <Badge tone="bad">Differs</Badge>
                      ) : diff != null ? (
                        <Badge tone="ok">Matches</Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {logger ? 'Data logger file' : "The reefer unit's own system"}
                      {r.setpoint_c != null ? `, set to ${r.setpoint_c.toFixed(0)} °C` : ''}
                      {r.alarms.length ? `, alarm: ${r.alarms.join(', ')}` : ''}
                    </p>
                    <p className="text-[0.65rem] text-slate-500">
                      Not one of the three sensors, so it doesn&apos;t vote. Shown as a second
                      witness.
                    </p>
                    <p className="proof text-[0.65rem] text-slate-500 truncate">
                      source {r.source}, supply {r.supply_c?.toFixed(1) ?? '–'}, return{' '}
                      {r.return_c?.toFixed(1) ?? '–'}, at {localTime(r.ts)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="grid lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-2">
            <h2>Inside the container</h2>
            <span className="text-xs text-slate-500">drag to rotate</span>
          </div>
          {snap ? <Container3D snap={snap} /> : <div className="h-[300px]" />}
          <p className="mt-2 text-xs text-slate-500">
            Round markers: Beluga&apos;s three sensors, which vote. Square markers at the front
            wall: the reefer unit&apos;s own supply and return air sensors, a second witness.
          </p>
        </div>
        <div className="panel p-4 space-y-4">
          <h2>Where the ship is</h2>
          {snap ? <RouteMap snap={snap} /> : null}
          {snap ? <LiveQR snap={snap} /> : null}
        </div>
      </section>

      <section className="grid lg:grid-cols-3 gap-5 [&>*]:min-w-0">
        <div className={`panel p-4 ${operator ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          <h2 className="mb-3">What happened, in order</h2>
          <ul className="divide-y divide-line max-h-80 overflow-auto">
            {snap?.events.length ? (
              snap.events.map((e) => (
                <li key={e.id} className="py-2 flex gap-3 text-sm">
                  <span className="w-5">{EVENT_ICON[e.kind] ?? '•'}</span>
                  <span className="num text-xs text-slate-500 w-32 shrink-0 pt-0.5">
                    {localShort(e.ts)}
                  </span>
                  <span className="text-slate-200">{e.detail}</span>
                </li>
              ))
            ) : (
              <li className="py-6 text-sm text-slate-500">
                No events yet. A clean voyage stays quiet.
              </li>
            )}
          </ul>
        </div>
        {operator && <SimPanel container={container} control={control} onChange={setControl} />}
      </section>
    </main>
  );
}

function Stat({
  label,
  value,
  sub,
  tone,
  proof,
}: {
  label: string;
  value: string;
  sub: string;
  tone: string;
  proof?: string;
}) {
  return (
    <div className="panel p-4">
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`font-display font-semibold num text-2xl md:text-3xl mt-1 ${tone}`}>{value}</p>
      <p className="text-xs text-slate-400 mt-1">{sub}</p>
      {proof && <p className="proof text-[0.65rem] text-slate-500 mt-0.5">{proof}</p>}
    </div>
  );
}

/** The one number that matters: how far the cargo is from the limit, in a sentence anyone can read. */
function TempHero({
  value,
  limit,
  agreeing,
  status,
}: {
  value: number | null;
  limit: number;
  agreeing: number;
  status: string | null;
}) {
  const margin = value == null ? null : limit - value;
  const warm = margin != null && margin < 0;
  const close = margin != null && margin >= 0 && margin < 1.5;
  // A gauge from 8 °C colder than the limit to 8 °C warmer; the limit sits in the middle.
  const pos = value == null ? 50 : Math.max(0, Math.min(100, 50 + ((value - limit) / 8) * 50));
  return (
    <div
      className={`panel col-span-2 p-4 md:p-5 ${warm ? 'border-bad/70' : close ? 'border-warn/70' : ''}`}
    >
      <p className="text-sm text-slate-400">Temperature in the container now</p>
      <p
        className={`font-display font-semibold num leading-none mt-1 text-6xl md:text-7xl ${warm ? 'text-bad' : close ? 'text-warn' : 'text-ice'}`}
      >
        {value != null ? value.toFixed(1) : '–'}
        <span className="text-3xl md:text-4xl align-top ml-1">°C</span>
      </p>
      <p className="mt-2 text-sm text-slate-200">
        {margin == null
          ? 'Waiting for the first readings.'
          : warm
            ? `Too warm: ${(-margin).toFixed(1)} °C above the ${limit} °C limit.`
            : close
              ? `Close to the limit: only ${margin.toFixed(1)} °C to spare.`
              : `Safe: ${margin.toFixed(1)} °C colder than the ${limit} °C limit.`}
        {status === 'trusted'
          ? ` ${agreeing === 3 ? 'All 3 sensors agree' : `${agreeing} of 3 sensors agree`}.`
          : status
            ? " The sensors don't agree yet."
            : ''}
      </p>
      <div
        className="relative mt-3 h-2 rounded-full bg-gradient-to-r from-ice/70 via-warn/70 to-bad/80"
        aria-hidden
      >
        <span
          className="absolute top-1/2 h-4 w-1 -translate-y-1/2 rounded bg-foreground/40"
          style={{ left: '50%' }}
        />
        <span
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
          style={{ left: `${pos}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[0.65rem] text-slate-500">
        <span>colder</span>
        <span>limit</span>
        <span>warmer</span>
      </div>
    </div>
  );
}

function Badge({ tone, children }: { tone: 'ok' | 'bad'; children: React.ReactNode }) {
  return (
    <span
      className={`text-xs px-2 py-0.5 rounded-full ${tone === 'ok' ? 'bg-ok/15 text-ok' : 'bg-bad/15 text-bad'}`}
    >
      {children}
    </span>
  );
}
