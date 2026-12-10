import type { Snapshot } from '@/lib/types';

const STYLE = {
  critical: { box: 'border-bad/60 bg-bad/10', dot: 'bg-bad', label: 'text-bad' },
  warn: { box: 'border-warn/60 bg-warn/10', dot: 'bg-warn', label: 'text-warn' },
  info: { box: 'border-ice/40 bg-ice/5', dot: 'bg-ice', label: 'text-ice' },
} as const;

/** Early warnings from the live data: what needs attention now, ideally before the limit is crossed. */
export function Alerts({ alerts }: { alerts: Snapshot['alerts'] }) {
  if (!alerts?.length) {
    return (
      <div className="panel px-4 py-3 text-sm text-slate-400 flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-ok" />
        No warnings: temperature steady, door closed, all three sensors agree.
      </div>
    );
  }
  return (
    <section aria-label="Alerts" className="grid gap-2 md:grid-cols-2">
      {alerts.map((a) => (
        <div
          key={a.key}
          role={a.level === 'critical' ? 'alert' : undefined}
          className={`rounded-xl border px-4 py-3 ${STYLE[a.level].box}`}
        >
          <p className={`flex items-center gap-2 font-medium ${STYLE[a.level].label}`}>
            <span
              className={`h-2 w-2 rounded-full ${STYLE[a.level].dot} ${a.level === 'critical' ? 'animate-pulse' : ''}`}
            />
            {a.title}
          </p>
          <p className="text-xs text-slate-300 mt-1">{a.detail}</p>
        </div>
      ))}
    </section>
  );
}
