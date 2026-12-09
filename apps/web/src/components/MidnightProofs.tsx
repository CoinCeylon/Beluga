import type { ProofStatus } from "@/lib/midnight";

const LIVE_CONTRACT = "f2021366b82629cff2c327aaa6fa382b314312ac3a744fcb693565252849d7f1";
const hm = (ts: string) => ts.slice(5, 16).replace("T", " ");

/** Midnight privacy proofs: buyer and insurer see "compliant" per batch of 12 readings, never the readings. */
export function MidnightProofs({ p, compact = false }: { p: ProofStatus | null | undefined; compact?: boolean }) {
  if (!p) {
    return (
      <p className="text-xs text-slate-500">
        Privacy proof on Midnight (buyer and insurer see &quot;compliant&quot; without the raw log): <span className="text-ok">contract live on Midnight Preview</span>.
        Prove this voyage from the laptop with <span className="num">pnpm prove</span>. <span className="num text-slate-600">contract {LIVE_CONTRACT.slice(0, 10)}…</span>
      </p>
    );
  }
  const all = p.proven === p.total && p.total > 0;
  const dry = p.network.startsWith("local");
  return (
    <div className="space-y-1.5 text-sm">
      <p>
        <span className={all ? "text-ok" : "text-warn"}>{p.proven} of {p.total}</span> batches of 12 readings proven at or below the limit on Midnight{" "}
        {dry ? <span className="text-warn">(local dry run, not on chain)</span> : <span className="text-slate-400">{p.network}</span>}.
        {p.refused > 0 && <span className="text-bad"> {p.refused} batch{p.refused > 1 ? "es" : ""} had a reading above the limit, so the circuit refuses to prove {p.refused > 1 ? "them" : "it"}.</span>}
      </p>
      <p className="text-xs text-slate-500">Only a salted commitment per batch is on chain; the temperatures stay private. {!dry && <><span className="num">contract {p.contract.slice(0, 10)}…</span> · </>}run {hm(p.at)} UTC</p>
      {!compact && (
        <div className="flex flex-wrap gap-1" aria-label="Midnight proof per batch">
          {p.batches.map((b) => (
            <span key={b.fromSeq} title={`${hm(b.fromTs)} → ${hm(b.toTs)} UTC · max ${b.maxC} °C${b.txId ? ` · tx ${b.txId}` : ""}`}
              className={`h-3 w-3 rounded-sm ${b.txId ? "bg-ok" : !b.provable ? "bg-bad" : "bg-slate-700"}`} />
          ))}
        </div>
      )}
    </div>
  );
}
