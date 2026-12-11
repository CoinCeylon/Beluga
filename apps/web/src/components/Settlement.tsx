'use client';
import type { Statement } from '@/lib/settlement';
import { TZ } from '@/lib/time';
import { useDialogs } from './Dialogs';

const ada = (n: number) => `${n.toLocaleString('en', { maximumFractionDigits: 6 })} tADA`;
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function left(iso: string) {
  const ms = Date.parse(iso) - Date.now();
  if (ms <= 0) return 'ended';
  const m = Math.ceil(ms / 60000);
  return m < 90 ? `${m} min left` : `${Math.round(m / 60)} h left`;
}

/**
 * The settlement statement: the money and what it rests on, who carried each warm spell under the Incoterm,
 * and the buyer's inspection window with its two choices (accept and release, or raise a quality claim).
 */
export function Settlement({
  st,
  role,
  busy,
  act,
  canRelease,
}: {
  st: Statement;
  role: string;
  busy: string | null;
  act: (action: string, extra?: object) => void;
  canRelease: boolean;
}) {
  const dialogs = useDialogs();
  const inWindow = st.status === 'inspection';
  const claimable =
    role === 'buyer' &&
    !st.claim &&
    st.window.deliveredAt &&
    ['inspection', 'waiting-sensors'].includes(st.status);

  async function release() {
    const ok = await dialogs.confirm({
      title: 'Accept the cargo and release the payment?',
      message: (
        <>
          {ada(st.lines.find((l) => l.total)?.ada ?? 0)} goes to the seller
          {st.sellerPct < 100 ? `, and the rest comes back to you` : ''}. This can't be undone, and
          it closes your chance to raise a quality claim here.
        </>
      ),
      confirmLabel: 'Accept and release',
    });
    if (ok) act('settle');
  }

  async function claim() {
    const reason = await dialogs.ask({
      title: 'Raise a quality claim',
      message:
        'Use this when the cargo arrived damaged in a way the sensors may not show, for example thawed and refrozen, or short. The automatic release stops, the claim is recorded on Cardano, and it goes to the seller and the insurer with the evidence file.',
      input: {
        label: "What is wrong, and the surveyor's report number",
        placeholder: 'e.g. 12 cartons soft at the core, survey SGS-RTM-0412',
        required: true,
        maxLength: 300,
      },
      confirmLabel: 'Raise the claim',
      danger: true,
    });
    if (reason) act('claim', { reason });
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-lg border border-line">
        <p className="border-b border-line px-3 py-2 text-xs text-slate-400">
          Settlement statement{st.final ? '' : ' (forecast from the live record)'} ·{' '}
          {st.incotermName}
        </p>
        <table className="w-full">
          <tbody>
            {st.lines.map((l) => (
              <tr key={l.label} className={l.total ? 'font-medium text-ice' : ''}>
                <td className="px-3 py-1.5">{l.label}</td>
                <td className="px-3 py-1.5 text-right num">{ada(l.ada)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-line px-3 py-2 text-xs text-slate-400">
          Evidence: {st.degreeMinutes} degree-minutes too warm, so the band is {st.bandText}.
          {st.final
            ? st.signedBy.includes('bridge')
              ? ` Signed by Beluga's bridge, confirmed by the ${st.signedBy.filter((x) => x !== 'bridge').join(' and the ')}.`
              : ' Signed by the sensors.'
            : ''}
        </p>
      </div>

      <details className="rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer text-slate-200">Who carried the risk</summary>
        <p className="mt-2 text-xs text-slate-400">
          Under {st.incoterm} the risk passes to the buyer {st.riskPasses}.
        </p>
        <ul className="mt-2 space-y-1 text-xs">
          {st.segments.map((x) => (
            <li key={x.id} className="flex flex-wrap justify-between gap-2">
              <span>
                {x.label} <span className="text-slate-500">· {x.custodian}</span>
              </span>
              <span className={x.degreeMinutes ? 'text-warn num' : 'text-slate-500 num'}>
                {x.degreeMinutes} degree-min · {x.risk}&apos;s risk
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-300">{st.liability}</p>
      </details>

      {st.claim && (
        <div className="rounded-lg border border-warn/60 p-3 text-xs space-y-1">
          <p className="text-warn font-medium">Quality claim raised {when(st.claim.at)}</p>
          <p>&ldquo;{st.claim.reason}&rdquo;</p>
          <p className="text-slate-400">
            The automatic release is on hold. The seller and the insurer have the claim and the
            evidence file; if they can&apos;t agree, the contract&apos;s arbitration clause applies.
            The money stays in escrow until the buyer releases it, or until the contract deadline (
            {when(st.deadline)}), when the seller can collect what the sensors justify.
          </p>
        </div>
      )}

      {st.window.endsAt && st.status !== 'released' && !st.claim && (
        <p className="text-xs text-slate-300">
          Inspection window: until <span className="num">{when(st.window.endsAt)}</span> (
          {left(st.window.endsAt)}).{' '}
          {st.window.autoRelease
            ? 'With no claim by then, the payment is released automatically, as the buyer agreed in the terms.'
            : 'The buyer pays from its own wallet, so it releases the payment itself; otherwise the seller can collect after the contract deadline.'}
        </p>
      )}

      {role === 'buyer' && canRelease && st.status !== 'released' && (
        <div className="flex flex-wrap gap-2">
          <button
            disabled={!!busy}
            onClick={release}
            className="rounded-lg bg-ice px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
          >
            {busy?.startsWith('settle')
              ? 'Waiting for your confirmation…'
              : '👆 Accept and release payment'}
          </button>
          {claimable && (
            <button
              disabled={!!busy}
              onClick={claim}
              className="rounded-lg border border-warn/70 px-4 py-2.5 text-sm text-warn disabled:opacity-50"
            >
              Raise a quality claim
            </button>
          )}
        </div>
      )}
      {role === 'buyer' && !canRelease && claimable && (
        <button
          disabled={!!busy}
          onClick={claim}
          className="rounded-lg border border-warn/70 px-4 py-2.5 text-sm text-warn disabled:opacity-50"
        >
          Raise a quality claim
        </button>
      )}
      {role === 'seller' &&
        st.final &&
        st.status !== 'released' &&
        Date.now() > Date.parse(st.deadline) && (
          <button
            disabled={!!busy}
            onClick={() => act('collect')}
            className="rounded-lg bg-ice px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
          >
            👆 Collect payment (contract deadline passed)
          </button>
        )}
      {inWindow && role === 'seller' && (
        <p className="text-xs text-slate-400">Waiting for the buyer to inspect the cargo.</p>
      )}
    </div>
  );
}
