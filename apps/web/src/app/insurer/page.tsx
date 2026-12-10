import { Nav } from "@/components/Nav";
import { claimFile } from "@/lib/claims";
import { requireAccountPage } from "@/lib/auth";
import { proofStatus } from "@/lib/midnight";
import { MidnightProofs } from "@/components/MidnightProofs";

export const metadata = { title: "Beluga · insurer view" };
export const dynamic = "force-dynamic";
const TX = "https://preprod.cardanoscan.io/transaction/";
const fmt = (ts: string | null) => (ts ? ts.slice(0, 16).replace("T", " ") : "–");

function Tx({ tx }: { tx: string | null }) {
  if (!tx) return <span className="text-slate-500">–</span>;
  if (tx === "offline") return <span className="text-warn">not on chain</span>;
  return <a href={TX + tx} target="_blank" rel="noreferrer" className="text-ice underline num">{tx.slice(0, 10)}…</a>;
}

export default async function Insurer({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAccountPage("/insurer");
  const container = (await searchParams).c ?? "MSKU1234567";
  const f = claimFile(container);
  const bandColor = f.risk.band === "Good" ? "text-ok" : f.risk.band === "Reject" ? "text-bad" : "text-warn";
  return (
    <>
      <Nav active="insurer" />
      <main className="mx-auto w-full max-w-4xl px-4 py-6 space-y-4">
        <header>
          <p className="text-xs uppercase tracking-[0.25em] text-ice/80">Insurer · read only</p>
          <h1 className="text-2xl font-semibold">Claim file <span className="num text-ice">{container}</span></h1>
          <p className="text-sm text-slate-400">Limit {f.limitC} °C. Every figure below comes from node-signed readings; nothing here can be edited by the shipper or by Beluga.</p>
          <a href={`/insurer/report?c=${container}`} className="mt-2 inline-block rounded-lg border border-line px-3 py-1.5 text-sm text-ice">Claim report (print or PDF)</a>
        </header>

        <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat k="Quality" v={<span className={bandColor}>{f.risk.band}</span>} />
          <Stat k="Degree-minutes over" v={f.risk.degreeMinutes.toLocaleString()} />
          <Stat k="Excursions" v={String(f.excursions.length)} />
          <Stat k="Evidence checks" v={<span className={f.evidence.ok ? "text-ok" : "text-bad"}>{f.evidence.checks.filter((c) => c.ok).length}/{f.evidence.checks.length} pass</span>} />
        </section>

        <section className="panel p-4 space-y-3">
          <h2 className="font-medium">Temperature excursions and who had custody</h2>
          {f.excursions.length === 0 ? <p className="text-sm text-ok">No excursion: the trusted temperature stayed at or below the limit for the whole voyage.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 text-left"><tr><th className="py-1 pr-3">Start (UTC)</th><th className="pr-3">Duration</th><th className="pr-3">Peak</th><th className="pr-3">Degree-min</th><th className="pr-3">Position</th><th>Custodian</th></tr></thead>
                <tbody>
                  {f.excursions.map((e) => (
                    <tr key={e.start} className="border-t border-line">
                      <td className="py-2 pr-3 num">{fmt(e.start)}</td>
                      <td className="pr-3 num">{Math.round(e.minutes / 60)} h</td>
                      <td className="pr-3 num text-bad">{e.peakC.toFixed(1)} °C</td>
                      <td className="pr-3 num">{Math.round(e.degreeMinutes).toLocaleString()}</td>
                      <td className="pr-3 num text-xs">{e.lat != null ? `${e.lat.toFixed(2)}, ${e.lon!.toFixed(2)}` : "–"}</td>
                      <td className="font-medium">{e.custodian}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel p-4 space-y-2">
          <h2 className="font-medium">Chain of custody</h2>
          <ul className="text-sm space-y-2">
            {f.custody.map((c) => (
              <li key={c.label} className="grid grid-cols-[1.5rem_1fr] sm:grid-cols-[1.5rem_1fr_auto_9rem] gap-x-3 gap-y-0.5 items-baseline">
                <span>{c.dispute ? "⚠️" : c.confirmed ? "✅" : "⏳"}</span>
                <span>
                  <span className="font-medium">{c.label}</span>
                  <span className="block text-xs text-slate-400">{c.from} → {c.to}{c.seal ? <> · seal <span className="num">{c.seal}</span></> : null}</span>
                </span>
                {c.dispute ? (
                  <>
                    <span className="col-start-2 sm:col-start-auto num text-xs text-slate-400">{fmt(c.voyageTime)}</span>
                    <span className="col-start-2 sm:col-start-auto text-xs">anchor <Tx tx={c.anchorTx} /></span>
                    <span className="col-start-2 sm:col-span-3 text-xs text-warn">⚠️ Disputed by {c.dispute.by}: &ldquo;{c.dispute.reason}&rdquo;</span>
                  </>
                ) : c.confirmed ? (
                  <>
                    <span className="col-start-2 sm:col-start-auto num text-xs text-slate-400">{fmt(c.voyageTime)}</span>
                    <span className="col-start-2 sm:col-start-auto text-xs">anchor <Tx tx={c.anchorTx} /></span>
                  </>
                ) : (
                  <span className="col-start-2 sm:col-start-auto sm:col-span-2 text-xs text-slate-500">waiting for both parties</span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="panel p-4 space-y-2">
          <h2 className="font-medium">Sensor incidents</h2>
          {f.nodeIncidents.length === 0 ? <p className="text-sm text-slate-400">None: all three nodes agreed and every reading verified.</p> : (
            <ul className="text-sm space-y-1">{f.nodeIncidents.map((e, i) => <li key={i}><span className="num text-slate-500 mr-2">{fmt(e.ts)}</span>{e.detail}</li>)}</ul>
          )}
        </section>

        <section className="panel p-4 space-y-2">
          <h2 className="font-medium">Privacy proof (Midnight)</h2>
          <MidnightProofs p={proofStatus(container, f.limitC)} />
        </section>

        <section className="panel p-4 space-y-2 text-sm">
          <h2 className="font-medium">Escrow outcome</h2>
          {!f.escrow ? <p className="text-slate-400">No agreement yet.</p> : (
            <>
              <p>{f.escrow.amountAda} tADA locked · lock <Tx tx={f.escrow.lockTx} /> · settle <Tx tx={f.escrow.settleTx} /></p>
              {f.escrow.settle ? <p>Paid {f.escrow.settle.pct}% to the seller ({f.escrow.settle.seller_ada} tADA); {f.escrow.settle.buyer_ada} tADA back to the buyer. Summary signed by nodes {f.escrow.settle.nodes}.</p> : <p className="text-slate-400">Not settled yet.</p>}
            </>
          )}
          <p className="text-slate-400">Full evidence: <a className="text-ice underline" href={`/api/evidence/${container}`}>download the evidence pack</a> and run <code className="text-xs">pnpm verify-evidence &lt;file&gt; --online</code>.</p>
        </section>
      </main>
    </>
  );
}

function Stat({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="panel p-4"><p className="text-xs text-slate-400">{k}</p><p className="text-xl font-semibold mt-1">{v}</p></div>;
}
