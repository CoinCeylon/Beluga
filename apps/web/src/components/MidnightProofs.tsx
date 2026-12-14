import type { ProofStatus } from '@/lib/midnight';
import { localShort, TZ_LABEL } from '@/lib/time';

const LIVE_CONTRACT = 'f2021366b82629cff2c327aaa6fa382b314312ac3a744fcb693565252849d7f1';
const hm = localShort;

/** Midnight privacy proofs: buyer and insurer see "compliant" per batch of 12 readings, never the readings. */
export function MidnightProofs({
  p,
  compact = false,
}: {
  p: ProofStatus | null | undefined;
  compact?: boolean;
}) {
  if (!p) {
    return (
      <p className="text-xs text-slate-500">
        Private proof: the buyer and insurer can see that every reading stayed within the limit
        without seeing the readings themselves (on Midnight). Not run for this voyage yet.
        <span className="proof">
          {' '}
          Run <span className="hash">pnpm prove</span> with the Midnight proof server; contract{' '}
          <span className="hash">{LIVE_CONTRACT.slice(0, 10)}…</span> on Midnight Preview.
        </span>
      </p>
    );
  }
  const all = p.proven === p.total && p.total > 0;
  const dry = p.network.startsWith('local');
  return (
    <div className="space-y-1.5 text-sm">
      <p>
        <span className={all ? 'text-ok' : 'text-warn'}>
          {p.proven} of {p.total}
        </span>{' '}
        groups of 12 readings privately proven to be within the limit{' '}
        {dry ? (
          <span className="text-warn">(practice run, not on the blockchain)</span>
        ) : (
          <span className="text-slate-400">on Midnight</span>
        )}
        .
        {p.refused > 0 && (
          <span className="text-bad">
            {' '}
            {p.refused} group{p.refused > 1 ? 's' : ''} had a reading above the limit, so{' '}
            {p.refused > 1 ? 'they' : 'it'} can't be proven.
          </span>
        )}
      </p>
      <p className="proof text-xs text-slate-500">
        Only a salted commitment per batch is on chain; the temperatures stay private. Network{' '}
        {p.network}.{' '}
        {!dry && (
          <>
            <span className="num">contract {p.contract.slice(0, 10)}…</span> ·{' '}
          </>
        )}
        run {hm(p.at)} {TZ_LABEL}
      </p>
      {!compact && (
        <div className="flex flex-wrap gap-1" aria-label="Midnight proof per batch">
          {p.batches.map((b) => (
            <span
              key={b.fromSeq}
              title={`${hm(b.fromTs)} → ${hm(b.toTs)} ${TZ_LABEL} · max ${b.maxC} °C${b.txId ? ` · tx ${b.txId}` : ''}`}
              className={`h-3 w-3 rounded-sm ${b.txId ? 'bg-ok' : !b.provable ? 'bg-bad' : 'bg-slate-700'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
