import { requireAccountPage } from '@/lib/auth';
import { claimFile } from '@/lib/claims';
import { proofStatus } from '@/lib/midnight';
import { claimNarrative } from '@/lib/narrative';
import { agreedProduct } from '@/lib/terms';
import { localTime, TZ_LABEL } from '@/lib/time';
import { PrintButton } from './PrintButton';

export const metadata = { title: 'Beluga · claim report' };
export const dynamic = 'force-dynamic';
const fmt = (ts: string | null) => localTime(ts);

export default async function Report({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAccountPage('/insurer/report');
  const container = (await searchParams).c ?? 'MSKU1234567';
  const f = claimFile(container);
  const proofs = proofStatus(container, f.limitC);
  const agreed = agreedProduct(container);
  const story = claimNarrative(f, proofs, agreed?.product ?? null);
  const txs = [
    ...f.custody
      .filter((c) => c.anchorTx && c.anchorTx !== 'offline')
      .map((c) => [`Handover: ${c.label}`, c.anchorTx!] as const),
    ...(f.escrow?.lockTx && f.escrow.lockTx !== 'offline'
      ? [['Escrow lock', f.escrow.lockTx] as const]
      : []),
    ...(f.escrow?.settleTx && f.escrow.settleTx !== 'offline'
      ? [['Escrow settle', f.escrow.settleTx] as const]
      : []),
  ];

  return (
    <main className="report mx-auto my-6 w-full max-w-[210mm] bg-white p-10 text-slate-900 shadow-xl print:my-0 print:p-0 print:shadow-none">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <a href={`/insurer?c=${container}`} className="text-sm text-sky-700 underline">
          ← Back to the claim file
        </a>
        <PrintButton />
      </div>

      <header className="border-b border-slate-300 pb-4">
        <div className="flex items-end gap-3">
          <img src="/brand/beluga-wordmark-ink.svg" alt="Beluga" className="h-7 w-auto" />
          <p className="text-sm text-slate-600">cold-chain claim report</p>
        </div>
        <h1 className="mt-1 text-2xl font-semibold">
          Container <span className="num">{container}</span>
        </h1>
        <p className="text-sm text-slate-600">
          {agreed ? `${agreed.product} · ${agreed.route} · ` : ''}limit {f.limitC} °C · generated{' '}
          {fmt(new Date().toISOString())} {TZ_LABEL}
        </p>
      </header>

      <section className="mt-5">
        <h2 className="text-base font-semibold">What happened</h2>
        <div className="mt-2 space-y-2 text-sm leading-relaxed">
          {story.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </section>

      <section className="mt-5 grid grid-cols-4 gap-3 text-sm">
        <Fig k="Quality band" v={f.risk.band} />
        <Fig k="Degree-minutes over" v={Math.round(f.risk.degreeMinutes).toLocaleString()} />
        <Fig k="Warmest trusted" v={f.risk.maxC != null ? `${f.risk.maxC.toFixed(1)} °C` : '–'} />
        <Fig
          k="Evidence checks"
          v={`${f.evidence.checks.filter((c) => c.ok).length}/${f.evidence.checks.length} pass`}
        />
      </section>

      <Section title="Temperature excursions">
        {f.excursions.length === 0 ? (
          <p className="text-sm">None.</p>
        ) : (
          <Table
            head={[
              `Start (${TZ_LABEL})`,
              'Duration',
              'Peak',
              'Degree-min',
              'Position',
              'Custodian',
            ]}
            rows={f.excursions.map((e) => [
              fmt(e.start),
              `${(e.minutes / 60).toFixed(1)} h`,
              `${e.peakC.toFixed(1)} °C`,
              Math.round(e.degreeMinutes).toLocaleString(),
              e.lat != null ? `${e.lat.toFixed(2)}, ${e.lon!.toFixed(2)}` : '–',
              e.custodian,
            ])}
          />
        )}
      </Section>

      <Section title="Chain of custody">
        <Table
          head={['Handover', 'From → to', `Voyage time (${TZ_LABEL})`, 'Status']}
          rows={f.custody.map((c) => [
            c.label + (c.seal ? ` (seal ${c.seal})` : ''),
            `${c.from} → ${c.to}`,
            fmt(c.voyageTime),
            c.dispute
              ? `Disputed by ${c.dispute.by}: "${c.dispute.reason}"`
              : c.confirmed
                ? 'Confirmed by both'
                : 'Not confirmed',
          ])}
        />
      </Section>

      {f.nodeIncidents.length > 0 && (
        <Section title="Sensor incidents">
          <Table
            head={[`Time (${TZ_LABEL})`, 'What the nodes recorded']}
            rows={f.nodeIncidents.slice(0, 30).map((e) => [fmt(e.ts), e.detail])}
          />
          {f.nodeIncidents.length > 30 && (
            <p className="mt-1 text-xs text-slate-500">
              …and {f.nodeIncidents.length - 30} more in the evidence pack.
            </p>
          )}
        </Section>
      )}

      <Section title="Evidence checks">
        <Table
          head={['Check', 'Result', 'Detail']}
          rows={f.evidence.checks.map((c) => [c.name, c.ok ? 'Pass' : 'FAIL', c.detail])}
        />
      </Section>

      <Section title="On-chain references">
        {txs.length === 0 ? (
          <p className="text-sm">No Cardano transactions yet.</p>
        ) : (
          <Table
            head={['What', 'Cardano Preprod transaction']}
            rows={txs.map(([k, tx]) => [k, tx])}
            mono
          />
        )}
        {proofs && !proofs.network.startsWith('local') && (
          <p className="mt-2 text-xs">
            Midnight {proofs.network} contract{' '}
            <span className="num break-all">{proofs.contract}</span>: {proofs.proven} of{' '}
            {proofs.total} batches proven.
          </p>
        )}
      </Section>

      <footer className="mt-6 border-t border-slate-300 pt-3 text-xs text-slate-600">
        <p>
          How to check this report yourself: download the evidence pack from{' '}
          <span className="num">/api/evidence/{container}</span> and run{' '}
          <span className="num">pnpm verify-evidence &lt;file&gt; --online</span>. It re-checks
          every node signature and hash chain offline, then confirms the hashes above on Cardano
          Preprod. Nothing in this report depends on trusting Beluga&apos;s server.
        </p>
        <p className="mt-1">
          Testnet demonstration (Cardano Preprod, Midnight Preview). Payment amounts are test ADA.
        </p>
      </footer>
    </main>
  );
}

function Fig({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded border border-slate-300 p-2">
      <p className="text-[0.65rem] text-slate-500">{k}</p>
      <p className="mt-0.5 font-semibold">{v}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 break-inside-avoid-page">
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Table({
  head,
  rows,
  mono = false,
}: {
  head: string[];
  rows: (string | number)[][];
  mono?: boolean;
}) {
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr>
          {head.map((h) => (
            <th
              key={h}
              className="border-b border-slate-400 py-1 pr-2 text-left font-medium text-slate-600"
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="break-inside-avoid">
            {r.map((c, j) => (
              <td
                key={j}
                className={`border-b border-slate-200 py-1 pr-2 align-top ${mono && j === 1 ? 'num break-all' : ''}`}
              >
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
