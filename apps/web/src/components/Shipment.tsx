"use client";
import { useCallback, useEffect, useState } from "react";
import EvidencePanel from "./EvidencePanel";
import { TermsForm } from "./TermsForm";
import { fingerprint } from "@/lib/fingerprint";
import { PARTIES, type Role } from "@/lib/roles";

const TX = "https://preprod.cardanoscan.io/transaction/";

type Ship = {
  chainEnabled: boolean;
  wallets: Record<string, { address: string; pkh: string } | null> | null;
  agreement: null | {
    terms: { product: string; route: string; limitC: number; bands: { maxDegreeMinutes: number; sellerPct: number }[]; deadline: number; nodeKeys: string[] };
    amount_lovelace: number; seller_at: string | null; forwarder_at: string | null; buyer_at: string | null;
    lock_tx: string | null; settle_tx: string | null; settle: null | { pct: number; seller_ada: number; buyer_ada: number; nodes: string };
  };
  handovers: { id: string; label: string; from: Role; to: Role; report: null | Record<string, unknown>; report_hash: string | null; from_at: string | null; to_at: string | null; anchor_tx: string | null;
    disputed_by: Role | null; dispute_reason: string | null; disputed_at: string | null }[];
  summary: null | { degreeMinutes: number; maxTempCenti: number; count: number; readingsRoot: string; sigs: { node: string }[] };
};

export function Shipment({ container }: { container: string }) {
  const [role, setRole] = useState<Role>("seller");
  const [s, setS] = useState<Ship | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refusing, setRefusing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [seal, setSeal] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/shipments/${container}`, { cache: "no-store" });
    if (r.ok) setS(await r.json());
  }, [container]);

  useEffect(() => {
    const saved = localStorage.getItem("beluga-role") as Role | null;
    if (saved) setRole(saved);
    load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [load]);

  const pick = (r: Role) => { setRole(r); localStorage.setItem("beluga-role", r); };

  async function act(action: string, extra: object = {}) {
    setErr(null);
    setBusy(action + JSON.stringify(extra));
    try {
      const assertion = await fingerprint(role);
      const res = await fetch(`/api/shipments/${container}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, role, assertion, ...extra }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setS(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const a = s?.agreement;
  const canSign = a && ((role === "forwarder" && !a.forwarder_at) || (role === "buyer" && !a.buyer_at));
  const allSigned = a && a.seller_at && a.forwarder_at && a.buyer_at;
  const delivered = s?.handovers.find((h) => h.id === "delivered");
  const sealNo = s?.handovers.find((h) => h.id === "sealed")?.report?.seal_no as string | undefined;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 space-y-4">
      <header className="space-y-3">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-ice/80">Shipment</p>
          <h1 className="text-2xl font-semibold">Container <span className="num text-ice">{container}</span></h1>
        </div>
        <div className="panel p-2 grid grid-cols-4 gap-1">
          {(Object.keys(PARTIES) as Role[]).map((r) => (
            <button key={r} onClick={() => pick(r)} className={`rounded-lg px-2 py-2 text-xs sm:text-sm ${role === r ? "bg-ice/15 text-ice" : "text-slate-400"}`}>{PARTIES[r].name}</button>
          ))}
        </div>
        <p className="text-xs text-slate-400">Acting as <b className="text-slate-200">{PARTIES[role].org}</b>{PARTIES[role].where ? `, ${PARTIES[role].where}` : ""}. Every action asks for your fingerprint.</p>
        {!s?.chainEnabled && <p className="text-xs text-warn">Cardano is off: add the demo wallet lines to .env to send real Preprod transactions.</p>}
        {err && <p className="text-sm text-bad">{err}</p>}
      </header>

      <Card n={1} title="Agreement" done={!!allSigned}>
        {!a ? (
          role === "seller" ? (
            <TermsForm busy={!!busy?.startsWith("create")} onSubmit={(terms) => act("create", { terms })} />
          ) : <p className="text-sm text-slate-400">Waiting for the seller to propose terms.</p>
        ) : (
          <div className="space-y-3 text-sm">
            <p>{a.terms.product} · {a.terms.route}</p>
            <p className="text-slate-400">Keep at or below {a.terms.limitC} °C. Payout by degree-minutes over the limit:</p>
            <div className="grid grid-cols-4 gap-2 text-center">
              {a.terms.bands.map((b) => (<div key={b.maxDegreeMinutes} className="rounded-lg border border-line p-2"><div className="num text-ice">{b.sellerPct}%</div><div className="text-[11px] text-slate-500">≤ {b.maxDegreeMinutes}</div></div>))}
              <div className="rounded-lg border border-line p-2"><div className="num text-bad">0%</div><div className="text-[11px] text-slate-500">more</div></div>
            </div>
            <ul className="text-xs space-y-1">
              {(["seller", "forwarder", "buyer"] as const).map((r) => (<li key={r}>{a[`${r}_at`] ? "✅" : "⏳"} {PARTIES[r].org}</li>))}
            </ul>
            <p className="text-[11px] text-slate-500 num">Node keys in terms: {a.terms.nodeKeys.map((k, i) => `${"ABC"[i]} ${k.slice(0, 8)}`).join(" · ")}</p>
            {canSign && <Btn busy={busy?.startsWith("sign")} onClick={() => act("sign")}>Sign terms</Btn>}
          </div>
        )}
      </Card>

      <Card n={2} title="Escrow" done={!!a?.lock_tx}>
        {a?.lock_tx ? (
          <p className="text-sm">{(a.amount_lovelace / 1e6).toFixed(0)} tADA locked in the Cardano escrow. <TxLink tx={a.lock_tx} /></p>
        ) : allSigned && role === "buyer" ? (
          <Btn busy={busy?.startsWith("lock")} onClick={() => act("lock")}>Lock {(a!.amount_lovelace / 1e6).toFixed(0)} tADA</Btn>
        ) : <p className="text-sm text-slate-400">{allSigned ? "Waiting for the buyer to lock the payment." : "Opens once all three parties sign."}</p>}
      </Card>

      <Card n={3} title="Handovers" done={!!delivered?.anchor_tx && !delivered?.disputed_at}>
        <ol className="space-y-3">
          {s?.handovers.map((h, i, all) => {
            const mine = role === h.from || role === h.to;
            const myDone = (role === h.from && h.from_at) || (role === h.to && h.to_at);
            const otherDone = role === h.from ? !!h.to_at : !!h.from_at;
            const prevClosed = i === 0 || !!((all[i - 1].from_at && all[i - 1].to_at) || all[i - 1].disputed_at); // custody goes in order
            const open = mine && !myDone && !h.disputed_at && prevClosed && !!a?.lock_tx;
            return (
              <li key={h.id} className={`rounded-lg border p-3 text-sm space-y-1 ${h.disputed_at ? "border-warn/60" : "border-line"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span>{h.disputed_at ? "⚠️" : h.anchor_tx ? "✅" : h.from_at || h.to_at ? "🟡" : "⚪"} {h.label}</span>
                  {open && (
                    <span className="flex gap-2">
                      {otherDone && h.from !== h.to && <button className="rounded-lg border border-warn/60 px-3 py-1 text-xs text-warn" onClick={() => { setRefusing(refusing === h.id ? null : h.id); setReason(""); }}>Refuse</button>}
                      {h.id === "sealed" && role === "seller" && !h.report && (
                        <input value={seal} onChange={(e) => setSeal(e.target.value.toUpperCase())} maxLength={20} placeholder="Seal no." aria-label="Container seal number"
                          className="w-28 rounded-lg border border-line bg-deep px-2 py-1 text-xs num" />
                      )}
                      <Btn small busy={busy?.includes(`"stage":"${h.id}"`) && busy.startsWith("handover")} onClick={() => act("handover", { stage: h.id, ...(h.id === "sealed" ? { sealNo: seal } : {}) })}>Confirm</Btn>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">{PARTIES[h.from].name}{h.from !== h.to ? ` → ${PARTIES[h.to].name}` : ""}{h.from_at ? " · handed over" : ""}{h.to_at && h.from !== h.to ? " · received" : ""}</p>
                {open && refusing === h.id && (
                  <form className="flex flex-col sm:flex-row gap-2 pt-1" onSubmit={(e) => { e.preventDefault(); act("dispute", { stage: h.id, reason }).then(() => setRefusing(null)); }}>
                    <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} required placeholder="Why? e.g. seal number does not match, cartons soft" aria-label="Reason for refusing"
                      className="flex-1 rounded-lg border border-line bg-deep px-3 py-1.5 text-xs" />
                    <button className="rounded-lg bg-warn text-background px-3 py-1.5 text-xs font-medium" disabled={!!busy}>👆 Refuse with fingerprint</button>
                  </form>
                )}
                {h.disputed_at && (
                  <p className="text-xs text-warn">Disputed by the {PARTIES[h.disputed_by!].name.toLowerCase()}: &ldquo;{h.dispute_reason}&rdquo;. The node evidence stays on record and settlement can still run.</p>
                )}
                {h.id === "delivered" && sealNo && !h.to_at && (role === "buyer" || role === "forwarder") && (
                  <p className="text-xs text-slate-300">Check the door seal before confirming: it should read <span className="num text-ice">{sealNo}</span>, as recorded at packing.</p>
                )}
                {h.report && (
                  <p className="text-xs text-slate-400">{h.report.seal_no ? <>Seal <span className="num text-slate-200">{String(h.report.seal_no)}</span> · </> : null}At handover: {String(h.report.trusted_temp_c ?? "–")} °C, band {String(h.report.quality_band)}, {String(h.report.readings)} signed readings. <span className="num">hash {h.report_hash?.slice(0, 12)}…</span> {h.anchor_tx ? <TxLink tx={h.anchor_tx} /> : (h.from_at && h.to_at) || h.disputed_at ? <span className="text-warn">anchoring on Cardano…</span> : null}</p>
                )}
              </li>
            );
          })}
        </ol>
      </Card>

      <Card n={4} title="Settlement" done={!!a?.settle_tx}>
        <p className="text-xs text-slate-500">Privacy proof on Midnight (buyer and insurer see &quot;compliant&quot; without the raw log): <span className="text-ok">contract live on Midnight Preview</span>, proofs submitted from the laptop CLI. <span className="num text-slate-600">contract f2021366b8…</span></p>
        {a?.settle_tx && a.settle ? (
          <div className="space-y-2">
            <p className="text-3xl num text-ice">{a.settle.pct}% <span className="text-base text-slate-400">to the seller</span></p>
            <p className="text-sm">{a.settle.seller_ada} tADA to the seller, {a.settle.buyer_ada} tADA back to the buyer. Signed by nodes {a.settle.nodes.split("").join(", ")}. <TxLink tx={a.settle_tx} /></p>
          </div>
        ) : s?.summary ? (
          <div className="space-y-2 text-sm">
            <p>Voyage summary: <span className="num">{s.summary.degreeMinutes}</span> degree-minutes over, max <span className="num">{(s.summary.maxTempCenti / 100).toFixed(1)} °C</span>, {s.summary.count} readings.</p>
            <p className="text-slate-400">Node signatures: {s.summary.sigs.length ? s.summary.sigs.map((x) => x.node).join(", ") : "waiting…"} (2 of 3 needed)</p>
            {role === "buyer" && s.summary.sigs.length >= 2 && a?.lock_tx && <Btn busy={busy?.startsWith("settle")} onClick={() => act("settle")}>Release payment</Btn>}
          </div>
        ) : delivered?.anchor_tx && (role === "buyer" || role === "seller") ? (
          <Btn busy={busy?.startsWith("close")} onClick={() => act("close")}>Close voyage and ask nodes to sign</Btn>
        ) : <p className="text-sm text-slate-400">Opens after delivery is confirmed.</p>}
      </Card>

      <EvidencePanel container={container} />
    </main>
  );
}

function Card({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className="panel p-4 space-y-3">
      <h2 className="font-medium flex items-center gap-2">
        <span className={`h-6 w-6 rounded-full grid place-items-center text-xs ${done ? "bg-ok text-background" : "border border-line text-slate-400"}`}>{done ? "✓" : n}</span>{title}
      </h2>
      {children}
    </section>
  );
}

function Btn({ children, onClick, busy, small }: { children: React.ReactNode; onClick: () => void; busy?: boolean; small?: boolean }) {
  return (
    <button disabled={busy} onClick={onClick} className={`rounded-lg bg-ice text-background font-medium disabled:opacity-50 ${small ? "px-3 py-1 text-xs" : "px-4 py-2.5 text-sm w-full sm:w-auto"}`}>
      {busy ? "Waiting for fingerprint…" : <>👆 {children}</>}
    </button>
  );
}

function TxLink({ tx }: { tx: string }) {
  if (tx === "offline") return <span className="text-xs text-warn">(not on chain)</span>;
  return <a className="text-ice underline text-xs" href={TX + tx} target="_blank" rel="noreferrer">view on Cardanoscan</a>;
}
