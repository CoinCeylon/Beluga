import { localShort, TZ_LABEL } from '@/lib/time';
import type { Snapshot } from '@/lib/types';

/** What the container says from sea, over the (simulated) satellite link, while the full logs wait for port. */
export function SatellitePanel({
  sat,
  limitC,
}: {
  sat: NonNullable<Snapshot['satellite']>;
  limitC: number;
}) {
  const l = sat.last;
  const warm = l.hi > limitC;
  return (
    <section className={`panel p-4 ${warm ? 'border-bad/60' : 'border-ice/40'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2>🛰️ Satellite summary from sea</h2>
        <span className="text-xs text-slate-500">
          Iridium Certus 100 link, simulated · full logs sync at the next port
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <Cell k="Up to" v={`${localShort(l.t)} ${TZ_LABEL}`} />
        <Cell
          k="Trusted min / max"
          v={`${l.lo.toFixed(1)} / ${l.hi.toFixed(1)} °C`}
          tone={warm ? 'text-bad' : 'text-ice'}
        />
        <Cell k="Confirmed by sensors" v={l.nodes.split('').join(', ')} />
        <Cell k="Size" v={`${l.bytes} bytes`} />
      </div>
      <p className="mt-2 text-xs text-slate-400">
        {warm ? `Above ${limitC} °C at sea. ` : ''}
        {l.n} readings covered{l.door ? `, door open ${l.door}×` : ''}
        {l.tilt ? `, ${l.tilt} tilt events` : ''}. {sat.count} summaries so far,{' '}
        {(sat.totalBytes / 1024).toFixed(1)} KB in total; the USD 35 plan allows 1 MB a month.
      </p>
    </section>
  );
}

function Cell({ k, v, tone = '' }: { k: string; v: string; tone?: string }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{k}</p>
      <p className={`num ${tone}`}>{v}</p>
    </div>
  );
}
