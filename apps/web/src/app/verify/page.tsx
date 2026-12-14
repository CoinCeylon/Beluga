import { Wordmark } from '@/components/Wordmark';
import { verifyReading } from '@/lib/queries';
import { localTime, TZ_LABEL } from '@/lib/time';
import { isWitnessLevel, WITNESS_LEVELS, type WitnessLevel } from '@beluga/core';

export const metadata = { title: 'Beluga · check a reading' };
const TX = 'https://preprod.cardanoscan.io/transaction/';

export default async function Verify({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams;
  const c = q.c ?? '',
    n = q.n ?? '',
    s = Number(q.s ?? 0),
    h = (q.h ?? '').toLowerCase();
  const v = verifyReading(c, n, s, '');
  const r = v.reading as Record<string, number | string> | null;
  const hashOk = !!r && typeof r.hash === 'string' && h.length >= 8 && r.hash.startsWith(h);
  const ok = hashOk && r!.sig_ok === 1 && r!.chain_ok === 1;
  const t = v.trusted as Record<string, number | string> | null;
  const wl = Number((v.agreement as { witness_level?: number } | null)?.witness_level ?? 3);
  const lvl = (isWitnessLevel(wl) ? wl : 3) as WitnessLevel;

  return (
    <main className="mx-auto max-w-md px-4 py-8 space-y-4">
      <div className="flex items-end gap-3">
        <Wordmark className="h-7" />
        <span className="text-sm text-slate-400">reading check</span>
      </div>
      <div className={`panel p-5 ${ok ? 'border-ok/50' : 'border-bad/50'}`}>
        <p className={`text-2xl font-semibold ${ok ? 'text-ok' : 'text-bad'}`}>
          {ok ? '✓ Genuine reading' : r ? '✗ Does not match' : '✗ Reading not found'}
        </p>
        <p className="text-sm text-slate-400 mt-1">
          Container <span className="num text-slate-200">{c}</span> · node {n} · reading #{s}
        </p>
      </div>
      {r && (
        <div className="panel p-5 space-y-3 text-sm">
          <Row k={`Time (${TZ_LABEL})`} v={localTime(String(r.ts))} />
          <Row k="Air at this node" v={`${Number(r.t_air).toFixed(1)} °C`} />
          <Row
            k="Trusted (2-of-3)"
            v={t?.value != null ? `${Number(t.value).toFixed(1)} °C · nodes ${t.agreeing}` : '–'}
          />
          <Row k="Signature" v={r.sig_ok ? 'valid ed25519' : 'invalid'} />
          <Row k="Hash chain" v={r.chain_ok ? 'linked to previous' : 'broken'} />
          <Row
            k="Countersigned by"
            v={v.attestedBy.length ? `nodes ${v.attestedBy.join(', ')}` : 'none'}
          />
          <Row
            k="Quality so far"
            v={`${v.riskSoFar.band} · ${v.riskSoFar.degreeMinutes} degree-minutes over`}
          />
          {v.sealNo && <Row k="Container seal at packing" v={v.sealNo} />}
          <p className="num text-[0.65rem] text-slate-500 break-all">hash {String(r.hash)}</p>
          <p className="num text-[0.65rem] text-slate-500 break-all">node key {v.pubkey}</p>
        </div>
      )}
      {(v.anchors.length > 0 || v.agreement) && (
        <div className="panel p-5 space-y-2 text-sm">
          <p className="font-medium">On Cardano</p>
          {v.agreement && (
            <p className="text-xs text-slate-400">
              Payout record: level {lvl}, {WITNESS_LEVELS[lvl].name.toLowerCase()} (
              {WITNESS_LEVELS[lvl].strength.toLowerCase()} evidence).
            </p>
          )}
          {!!v.agreement?.lock_tx && (
            <Link label="Payment locked in escrow" tx={String(v.agreement.lock_tx)} />
          )}
          {v.anchors.map((a) => (
            <Link key={String(a.stage)} label={`Handover: ${a.stage}`} tx={String(a.anchor_tx)} />
          ))}
          {!!v.agreement?.settle_tx && (
            <Link label="Escrow settled" tx={String(v.agreement.settle_tx)} />
          )}
        </div>
      )}
    </main>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-slate-400">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

function Link({ label, tx }: { label: string; tx: string }) {
  return tx === 'offline' ? (
    <p className="text-slate-400">
      {label} <span className="text-warn text-xs">(not on chain)</span>
    </p>
  ) : (
    <p>
      <a className="text-ice underline" href={TX + tx} target="_blank" rel="noreferrer">
        {label}
      </a>
    </p>
  );
}
