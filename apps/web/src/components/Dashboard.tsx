"use client";
import { useEffect, useState } from "react";
import type { Snapshot, SimControl } from "@/lib/types";
import { TempChart, NODE_COLORS } from "./TempChart";
import { SimPanel } from "./SimPanel";
import { RouteMap } from "./RouteMap";
import { LiveQR } from "./LiveQR";
import { Alerts } from "./Alerts";
import { SatellitePanel } from "./SatellitePanel";
import dynamic from "next/dynamic";
import { NODE_POSITIONS } from "@beluga/core";

const Container3D = dynamic(() => import("./Container3D"), { ssr: false, loading: () => <div className="h-[300px] md:h-[340px]" /> });

const BAND_STYLE: Record<string, string> = {
  Good: "text-ok", Watch: "text-warn", "At risk": "text-orange-400", Reject: "text-bad",
};
const EVENT_ICON: Record<string, string> = {
  door_open: "🚪", agreement: "✍️", escrow_locked: "🔒", handover: "🤝", handover_anchored: "⚓", summary_requested: "📋", summary_signed: "🖊️", escrow_settled: "💸", excursion_start: "🔥", excursion_end: "❄️", sensor_disagreement: "⚠️", sensors_agree: "✅",
  chain_break: "⛓️", gap: "🔌", bad_signature: "✖️", key_changed: "🔑", alert: "🔔",
};

export function Dashboard({ container, operator = false }: { container: string; operator?: boolean }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [control, setControl] = useState<SimControl | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [s, c] = await Promise.all([
          fetch(`/api/containers/${container}`, { cache: "no-store" }).then((r) => r.json()),
          fetch(`/api/sim/control?container=${container}`, { cache: "no-store" }).then((r) => r.json()),
        ]);
        if (alive) { setSnap(s); setControl(c); }
      } catch { /* retry next tick */ }
    };
    load();
    const id = setInterval(load, 2000);
    return () => { alive = false; clearInterval(id); };
  }, [container]);

  const latest = snap?.trusted.at(-1);
  const lastReading = snap?.readings.at(-1);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 md:py-8 space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-ice/80">Beluga · reefer proof</p>
          <h1 className="text-2xl md:text-3xl font-semibold">Container <span className="num text-ice">{container}</span></h1>
          <p className="text-sm text-slate-400">{snap?.agreed ? `${snap.agreed.product} · ${snap.agreed.route}` : "Frozen yellowfin tuna · Colombo → Rotterdam"} · limit {snap?.limitC ?? -18} °C</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className={`h-2 w-2 rounded-full ${control?.offline ? "bg-warn" : "bg-ok animate-pulse"}`} />
          {control?.offline ? "At sea, no link: nodes buffering" : "Live"}
        </div>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Trusted temperature" value={latest?.value != null ? `${latest.value.toFixed(1)} °C` : "–"}
          sub={latest ? (latest.status === "trusted" ? `${latest.agreeing.length} of 3 nodes agree` : latest.status) : ""}
          tone={latest?.value != null && latest.value > (snap?.limitC ?? -18) ? "text-bad" : "text-ice"} />
        <Stat label="Quality risk" value={snap?.risk.band ?? "–"} sub={`${snap?.risk.degreeMinutes ?? 0} degree-minutes over`} tone={BAND_STYLE[snap?.risk.band ?? "Good"]} />
        <Stat label="Shelf life left (AI forecast)" value={`${snap?.shelf.daysLeftAtMinus18 ?? 365} d`}
          sub={snap?.shelf.extraLossDays ? `${snap.shelf.extraLossDays} days lost to temperature abuse · payout ${snap.risk.payoutPct}%` : `at −18 °C · seller payout ${snap?.risk.payoutPct ?? 100}%`}
          tone={snap?.shelf.extraLossDays ? "text-warn" : "text-foreground"} />
        <Stat label="Verified readings" value={`${snap?.totals.sigOk ?? 0}/${snap?.totals.readings ?? 0}`}
          sub={`${snap?.totals.attestOk ?? 0} peer countersignatures`} tone="text-ok" />
      </section>

      {snap ? <Alerts alerts={snap.alerts} /> : null}
      {snap?.satellite && control?.offline && (!lastReading || snap.satellite.last.t > lastReading.ts) ? <SatellitePanel sat={snap.satellite} limitC={snap.limitC} /> : null}

      <section className="grid lg:grid-cols-3 gap-5 [&>*]:min-w-0">
        <div className="panel p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-medium">Air temperature</h2>
            <div className="hidden sm:flex gap-3 text-xs text-slate-400">
              {Object.entries(NODE_COLORS).map(([n, c]) => (
                <span key={n} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: c }} />Node {n}</span>
              ))}
              <span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-foreground" />Trusted (2-of-3)</span>
            </div>
          </div>
          {snap ? <TempChart snap={snap} /> : <div className="h-[260px]" />}
          <p className="text-xs text-slate-500 mt-1">
            {lastReading ? `Last reading ${lastReading.ts.slice(0, 16).replace("T", " ")} UTC at ${lastReading.lat?.toFixed(2)}, ${lastReading.lon?.toFixed(2)}` : ""}
          </p>
        </div>

        <div className="panel p-4">
          <h2 className="font-medium mb-3">Nodes in the container</h2>
          <ul className="space-y-2">
            {["A", "B", "C"].map((n) => {
              const p = snap?.perNode.find((x) => x.node === n);
              const outlier = latest?.outliers.includes(n);
              const stale = p && latest && p.seq < latest.seq - 1;
              return (
                <li key={n} className="rounded-lg border border-line bg-deep/60 p-3 flex items-center gap-3">
                  <span className="h-8 w-8 rounded-full grid place-items-center text-sm font-semibold text-background" style={{ background: NODE_COLORS[n] }}>{n}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="num text-lg">{p ? `${p.t_air.toFixed(1)} °C` : "–"}</span>
                      {stale ? <Badge tone="bad">silent</Badge> : outlier ? <Badge tone="bad">outvoted</Badge> : p ? <Badge tone="ok">agrees</Badge> : null}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {p ? `sig ${p.sig_ok ? "✓" : "✗"} · chain ${p.chain_ok ? "✓" : "✗"} · ${p.attested}/2 countersigned · case ${p.case_c.toFixed(0)} °C` : "no data"}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{NODE_POSITIONS[n as "A" | "B" | "C"]} · <span className="num">{snap?.nodes.find((x) => x.node === n)?.pubkey.slice(0, 16)}…</span></p>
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
            <h2 className="font-medium">Inside the reefer</h2>
            <span className="text-xs text-slate-500">drag to rotate</span>
          </div>
          {snap ? <Container3D snap={snap} /> : <div className="h-[300px]" />}
        </div>
        <div className="panel p-4 space-y-4">
          <h2 className="font-medium">Voyage</h2>
          {snap ? <RouteMap snap={snap} /> : null}
          {snap ? <LiveQR snap={snap} /> : null}
        </div>
      </section>

      <section className="grid lg:grid-cols-3 gap-5 [&>*]:min-w-0">
        <div className={`panel p-4 ${operator ? "lg:col-span-2" : "lg:col-span-3"}`}>
          <h2 className="font-medium mb-3">Evidence log</h2>
          <ul className="divide-y divide-line max-h-80 overflow-auto">
            {snap?.events.length ? snap.events.map((e) => (
              <li key={e.id} className="py-2 flex gap-3 text-sm">
                <span className="w-5">{EVENT_ICON[e.kind] ?? "•"}</span>
                <span className="num text-xs text-slate-500 w-32 shrink-0 pt-0.5">{e.ts.slice(5, 16).replace("T", " ")}</span>
                <span className="text-slate-200">{e.detail}</span>
              </li>
            )) : <li className="py-6 text-sm text-slate-500">No events yet. A clean voyage stays quiet.</li>}
          </ul>
        </div>
        {operator && <SimPanel container={container} control={control} onChange={setControl} />}
      </section>
    </main>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`num text-2xl md:text-3xl mt-1 ${tone}`}>{value}</p>
      <p className="text-xs text-slate-500 mt-1">{sub}</p>
    </div>
  );
}

function Badge({ tone, children }: { tone: "ok" | "bad"; children: React.ReactNode }) {
  return <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${tone === "ok" ? "bg-ok/15 text-ok" : "bg-bad/15 text-bad"}`}>{children}</span>;
}
