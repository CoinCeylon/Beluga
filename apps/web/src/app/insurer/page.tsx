import { MidnightProofs } from '@/components/MidnightProofs';
import { Nav } from '@/components/Nav';
import { requireAccountPage } from '@/lib/auth';
import { claimFile } from '@/lib/claims';
import { proofStatus } from '@/lib/midnight';
import { localTime, TZ_LABEL } from '@/lib/time';
import { WITNESS_LEVELS } from '@beluga/core';

export const metadata = { title: 'Beluga · insurer view' };
export const dynamic = 'force-dynamic';
const TX = 'https://preprod.cardanoscan.io/transaction/';
const fmt = (ts: string | null) => localTime(ts);

function Tx({ tx }: { tx: string | null }) {
  if (!tx) return <span className="text-slate-500">–</span>;
  if (tx === 'offline') return <span className="text-warn">not on chain</span>;
  return (
    <a href={TX + tx} target="_blank" rel="noreferrer" className="text-ice underline num">
      {tx.slice(0, 10)}…
    </a>
  );
}

export default async function Insurer({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAccountPage('/insurer');
  const container = (await searchParams).c ?? 'MSKU1234567';
  const f = claimFile(container);
  const bandColor =
    f.risk.band === 'Good' ? 'text-ok' : f.risk.band === 'Reject' ? 'text-bad' : 'text-warn';
  return (
    <>
      <Nav active="insurer" />
      <main className="mx-auto w-full max-w-6xl px-4 lg:px-8 py-6 space-y-4">
        <header>
          <h1 className="text-3xl">
            Claim file <span className="text-ice">{container}</span>
          </h1>
          <p className="text-slate-300">
            For the insurer, read only. Limit {f.limitC} °C. Every figure comes from readings the
            sensors signed, so neither the shipper nor Beluga can change them.
          </p>
          <a
            href={`/insurer/report?c=${container}`}
            className="mt-2 inline-block rounded-lg border border-line px-3 py-1.5 text-sm text-ice"
          >
            Claim report (print or PDF)
          </a>
        </header>

        <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat k="Cargo condition" v={<span className={bandColor}>{f.risk.band}</span>} />
          <Stat
            k="Time too warm"
            v={f.risk.minutesAbove ? `${+(f.risk.minutesAbove / 60).toFixed(1)} h` : 'None'}
          />
          <Stat k="Times it got too warm" v={String(f.excursions.length)} />
          <Stat
            k="Record checks"
            v={
              <span className={f.evidence.ok ? 'text-ok' : 'text-bad'}>
                {f.evidence.checks.filter((c) => c.ok).length} of {f.evidence.checks.length} pass
              </span>
            }
          />
        </section>

        <section className="panel p-4 space-y-3">
          <h2>When it got too warm, and who had the cargo</h2>
          {f.excursions.length === 0 ? (
            <p className="text-sm text-ok">
              No excursion: the cargo stayed at or below the limit for the whole voyage.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 text-left">
                  <tr>
                    <th className="py-1 pr-3">Start ({TZ_LABEL})</th>
                    <th className="pr-3">Duration</th>
                    <th className="pr-3">Peak</th>
                    <th className="pr-3 proof">Degree-min</th>
                    <th className="pr-3">Position</th>
                    <th>Who had it</th>
                  </tr>
                </thead>
                <tbody>
                  {f.excursions.map((e) => (
                    <tr key={e.start} className="border-t border-line">
                      <td className="py-2 pr-3 num">{fmt(e.start)}</td>
                      <td className="pr-3 num">{Math.round(e.minutes / 60)} h</td>
                      <td className="pr-3 num text-bad">{e.peakC.toFixed(1)} °C</td>
                      <td className="pr-3 num proof">
                        {Math.round(e.degreeMinutes).toLocaleString()}
                      </td>
                      <td className="pr-3 num text-xs">
                        {e.lat != null ? `${e.lat.toFixed(2)}, ${e.lon!.toFixed(2)}` : '–'}
                      </td>
                      <td className="font-medium">{e.custodian}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel p-4 space-y-2">
          <h2>Chain of custody</h2>
          <ul className="text-sm space-y-2">
            {f.custody.map((c) => (
              <li
                key={c.label}
                className="grid grid-cols-[1.5rem_1fr] sm:grid-cols-[1.5rem_1fr_auto_9rem] gap-x-3 gap-y-0.5 items-baseline"
              >
                <span>{c.dispute ? '⚠️' : c.confirmed ? '✅' : '⏳'}</span>
                <span>
                  <span className="font-medium">{c.label}</span>
                  <span className="block text-xs text-slate-400">
                    {c.from} → {c.to}
                    {c.seal ? (
                      <>
                        {' '}
                        · seal <span className="num">{c.seal}</span>
                      </>
                    ) : null}
                  </span>
                </span>
                {c.dispute ? (
                  <>
                    <span className="col-start-2 sm:col-start-auto num text-xs text-slate-400">
                      {fmt(c.voyageTime)}
                    </span>
                    <span className="col-start-2 sm:col-start-auto text-xs proof">
                      recorded <Tx tx={c.anchorTx} />
                    </span>
                    <span className="col-start-2 sm:col-span-3 text-xs text-warn">
                      ⚠️ Disputed by {c.dispute.by}: &ldquo;{c.dispute.reason}&rdquo;
                    </span>
                  </>
                ) : c.confirmed ? (
                  <>
                    <span className="col-start-2 sm:col-start-auto num text-xs text-slate-400">
                      {fmt(c.voyageTime)}
                    </span>
                    <span className="col-start-2 sm:col-start-auto text-xs proof">
                      recorded <Tx tx={c.anchorTx} />
                    </span>
                  </>
                ) : (
                  <span className="col-start-2 sm:col-start-auto sm:col-span-2 text-xs text-slate-500">
                    waiting for both parties
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="panel p-4 space-y-2">
          <h2>Sensor incidents</h2>
          {f.nodeIncidents.length === 0 ? (
            <p className="text-sm text-slate-400">
              None: all three sensors agreed and every reading checked out.
            </p>
          ) : (
            <ul className="text-sm space-y-1">
              {f.nodeIncidents.map((e, i) => (
                <li key={i}>
                  <span className="num text-slate-500 mr-2">{fmt(e.ts)}</span>
                  {e.detail}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel p-4 space-y-2">
          <h2>Private proof of compliance</h2>
          <MidnightProofs p={proofStatus(container, f.limitC)} />
        </section>

        <section className="panel p-4 space-y-2 text-sm">
          <h2>Payment</h2>
          {!f.escrow ? (
            <p className="text-slate-400">No agreement yet.</p>
          ) : (
            <>
              <p>
                The payout follows{' '}
                <b>
                  level {f.escrow.witnessLevel}, {WITNESS_LEVELS[f.escrow.witnessLevel].name}
                </b>
                : you trust {WITNESS_LEVELS[f.escrow.witnessLevel].trust}.
              </p>
              <p>
                {f.escrow.amountAda} test ADA was locked until delivery.{' '}
                <span className="proof">
                  Lock <Tx tx={f.escrow.lockTx} />, release <Tx tx={f.escrow.settleTx} />.
                </span>
              </p>
              {f.escrow.settle ? (
                <p>
                  Paid {f.escrow.settle.pct}% to the seller ({f.escrow.settle.seller_ada} test ADA)
                  and {f.escrow.settle.buyer_ada} test ADA back to the buyer, by the agreed terms.{' '}
                  <span className="proof">
                    Summary signed by{' '}
                    {f.escrow.witnessLevel < 3 && f.escrow.settle.signers
                      ? f.escrow.settle.signers.join(', ')
                      : `sensors ${f.escrow.settle.nodes}`}
                    .
                  </span>
                </p>
              ) : (
                <p className="text-slate-400">Not released yet.</p>
              )}
            </>
          )}
          <p className="text-slate-400">
            Want to check it yourself?{' '}
            <a className="text-ice underline" href={`/api/evidence/${container}`}>
              Download the full record
            </a>
            .{' '}
            <span className="proof">
              Run <code className="text-xs">pnpm verify-evidence &lt;file&gt; --online</code> to
              re-check every signature and the Cardano records without trusting this server.
            </span>
          </p>
        </section>
      </main>
    </>
  );
}

function Stat({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="panel p-4">
      <p className="text-sm text-slate-400">{k}</p>
      <p className="font-display text-2xl font-semibold mt-1">{v}</p>
    </div>
  );
}
