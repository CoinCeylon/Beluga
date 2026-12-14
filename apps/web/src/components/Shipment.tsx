'use client';
import { signInWallet } from '@/lib/cardano';
import { confirmStep } from '@/lib/fingerprint';
import type { ProofStatus } from '@/lib/midnight';
import { PARTIES, type Role } from '@/lib/roles';
import type { Statement } from '@/lib/settlement';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import EvidencePanel from './EvidencePanel';
import { LoggerUpload } from './LoggerUpload';
import { ManualReadings, type ManualReading } from './ManualReadings';
import { MidnightProofs } from './MidnightProofs';
import { Settlement } from './Settlement';
import { TermsForm } from './TermsForm';
import { WalletCard } from './WalletCard';

const TX = 'https://preprod.cardanoscan.io/transaction/';

// What to tell the person once a step went through.
const DONE: Record<string, string> = {
  create: 'Terms sent to the forwarder and buyer to sign',
  sign: 'You signed the terms',
  lock: 'Payment locked until delivery',
  handover: 'Handover recorded',
  dispute: 'Your refusal is recorded, with your reason',
  close: 'Shipment closed',
  'manual-reading': 'Reading added. Another company now countersigns it.',
  'countersign-reading': 'Reading countersigned',
  'confirm-summary': 'Voyage summary confirmed',
  settle: 'Payment released',
  collect: 'Payment collected',
  claim: 'Claim recorded',
};

type Ship = {
  chainEnabled: boolean;
  wallets: Record<string, { address: string; pkh: string; own: boolean } | null> | null;
  agreement: null | {
    terms: {
      product: string;
      route: string;
      limitC: number;
      bands: { maxDegreeMinutes: number; sellerPct: number }[];
      deadline: number;
      nodeKeys: string[];
      witnessLevel?: 0 | 1 | 2 | 3;
      ownWallet?: Record<'buyer' | 'seller' | 'forwarder', boolean>;
    };
    amount_lovelace: number;
    seller_at: string | null;
    forwarder_at: string | null;
    buyer_at: string | null;
    lock_tx: string | null;
    settle_tx: string | null;
    settle: null | {
      pct: number;
      seller_ada: number;
      buyer_ada: number;
      nodes: string;
      signers?: string[];
      witnessLevel?: number;
    };
  };
  handovers: {
    id: string;
    label: string;
    from: Role;
    to: Role;
    report: null | Record<string, unknown>;
    report_hash: string | null;
    from_at: string | null;
    to_at: string | null;
    anchor_tx: string | null;
    disputed_by: Role | null;
    dispute_reason: string | null;
    disputed_at: string | null;
  }[];
  summary: null | {
    degreeMinutes: number;
    maxTempCenti: number;
    count: number;
    readingsRoot: string;
    sigs: { node: string }[];
  };
  witness: {
    level: 0 | 1 | 2 | 3;
    name: string;
    source: string;
    trust: string;
    strength: string;
    rows: number | null;
  };
  manual: ManualReading[];
  midnight: ProofStatus | null;
  statement: Statement | null;
};

export function Shipment({
  container,
  role,
  org,
}: {
  container: string;
  role: Role | 'operator';
  org: string;
}) {
  const [s, setS] = useState<Ship | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refusing, setRefusing] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [seal, setSeal] = useState('');

  const load = useCallback(async () => {
    const r = await fetch(`/api/shipments/${container}`, { cache: 'no-store' });
    if (r.ok) setS(await r.json());
  }, [container]);

  useEffect(() => {
    load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [load]);

  async function act(action: string, extra: object = {}) {
    let walletStep = false;
    setBusy(action + JSON.stringify(extra));
    try {
      const proof = await confirmStep();
      const res = await fetch(`/api/shipments/${container}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...proof, ...extra }),
      });
      let j = await res.json();
      if (!res.ok) throw new Error(j.error);
      if (j.sign) {
        // The buyer pays from their own wallet: it shows them the transaction and signs it.
        setBusy(action + '-wallet');
        walletStep = true;
        const witnessSet = await toast
          .promise(signInWallet(j.sign), {
            loading: 'Check your wallet: it is asking you to approve the payment.',
            success: 'Payment approved in your wallet. Sending it…',
            error: (e: Error) => e.message,
          })
          .unwrap();
        const r2 = await fetch(`/api/shipments/${container}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'submit-signed', witnessSet }),
        });
        j = await r2.json();
        if (!r2.ok) throw new Error(j.error);
      }
      setS(j);
      toast.success(DONE[action] ?? 'Done');
    } catch (e) {
      const m = (e as Error)?.message ?? '';
      // The wallet step already showed its own message.
      if (!walletStep)
        toast.error(
          /NotAllowed|timed out/i.test(m)
            ? 'The fingerprint / PIN request was cancelled or timed out. Nothing was changed. Try again.'
            : m || 'That did not work. Try again.'
        );
    } finally {
      setBusy(null);
    }
  }

  const a = s?.agreement;
  const canSign =
    a && ((role === 'forwarder' && !a.forwarder_at) || (role === 'buyer' && !a.buyer_at));
  const allSigned = a && a.seller_at && a.forwarder_at && a.buyer_at;
  const delivered = s?.handovers.find((h) => h.id === 'delivered');
  const lowLevel = !!s?.witness && s.witness.level < 3;
  const sealNo = s?.handovers.find((h) => h.id === 'sealed')?.report?.seal_no as string | undefined;

  return (
    <main className="mx-auto w-full max-w-[96rem] px-4 lg:px-8 py-6 space-y-5">
      <header className="space-y-3">
        <h1 className="text-3xl">
          Shipment <span className="num text-ice">{container}</span>
        </h1>
        <Stepper
          steps={[
            { label: 'Terms signed', done: !!allSigned },
            { label: 'Payment locked', done: !!a?.lock_tx },
            {
              label: `Handovers ${s?.handovers.filter((h) => h.anchor_tx).length ?? 0}/${s?.handovers.length ?? 0}`,
              done: !!delivered?.anchor_tx && !delivered?.disputed_at,
            },
            { label: 'Paid out', done: !!a?.settle_tx },
          ]}
        />
        <p className="text-xs text-slate-400">
          Signed in as <b className="text-slate-200">{org}</b>
          {role !== 'operator' && PARTIES[role].where ? `, ${PARTIES[role].where}` : ''}.
          {role === 'insurer' || role === 'operator'
            ? ' You can follow every step; only the three trading companies sign them.'
            : ' You only see buttons for your own steps, and each one asks for your fingerprint (or your wallet, if you signed in with it).'}
        </p>
        {!s?.chainEnabled && (
          <p className="text-xs text-warn">
            Test mode: payments and records are not sent to the blockchain.{' '}
            <span className="proof">Add the demo wallet lines to .env to use Cardano Preprod.</span>
          </p>
        )}
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] items-start">
        <div className="space-y-4 min-w-0">
          <Card n={1} title="Agree the terms" done={!!allSigned}>
            {!a ? (
              role === 'seller' ? (
                <TermsForm
                  busy={!!busy?.startsWith('create')}
                  onSubmit={(terms) => act('create', { terms })}
                />
              ) : (
                <p className="text-sm text-slate-400">Waiting for the seller to propose terms.</p>
              )
            ) : (
              <div className="space-y-3 text-sm">
                <p>
                  {a.terms.product}, {a.terms.route}.
                </p>
                <p className="text-slate-400">
                  Keep at or below {a.terms.limitC} °C. What the seller gets depends on how long and
                  how far the cargo was too warm:
                </p>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {a.terms.bands.map((b, i) => (
                    <div key={b.maxDegreeMinutes} className="rounded-lg border border-line p-2">
                      <div className="num text-ice text-lg">{b.sellerPct}%</div>
                      <div className="text-xs text-slate-400">
                        {i === 0 ? 'never too warm' : `up to ${feelShort(b.maxDegreeMinutes)}`}
                      </div>
                      <div className="proof text-[0.65rem] text-slate-500">
                        ≤ {b.maxDegreeMinutes} degree-min
                      </div>
                    </div>
                  ))}
                  <div className="rounded-lg border border-line p-2">
                    <div className="num text-bad text-lg">0%</div>
                    <div className="text-xs text-slate-400">worse</div>
                  </div>
                </div>
                {s?.witness && <WitnessBadge w={s.witness} />}
                <ul className="text-xs space-y-1">
                  {(['seller', 'forwarder', 'buyer'] as const).map((r) => (
                    <li key={r}>
                      {a[`${r}_at`] ? '✅ Signed:' : '⏳ Waiting for'} {PARTIES[r].org}
                      {a.terms.ownWallet && (
                        <span className="text-slate-500">
                          {' '}
                          ({a.terms.ownWallet[r] ? 'own wallet' : 'Beluga demo wallet'})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="proof text-[0.65rem] text-slate-500 hash">
                  {lowLevel
                    ? 'Keys written into the terms (any 2 sign the summary)'
                    : 'Sensor keys written into the terms'}
                  :{' '}
                  {a.terms.nodeKeys
                    .map(
                      (k, i) =>
                        `${lowLevel ? ['bridge', 'forwarder', 'buyer'][i] : 'ABC'[i]} ${k.slice(0, 8)}`
                    )
                    .join(' · ')}
                </p>
                {canSign && (
                  <Btn busy={busy?.startsWith('sign')} onClick={() => act('sign')}>
                    Sign terms
                  </Btn>
                )}
              </div>
            )}
          </Card>

          <Card n={2} title="Payment held until delivery" done={!!a?.lock_tx}>
            {a?.lock_tx ? (
              <p className="text-sm">
                {(a.amount_lovelace / 1e6).toFixed(0)} test ADA is locked. Nobody can take it out,
                not even Beluga: it is paid out automatically by the agreed terms, or returned to
                the buyer if the voyage never closes. <TxLink tx={a.lock_tx} />
              </p>
            ) : allSigned && role === 'buyer' ? (
              <Btn busy={busy?.startsWith('lock')} onClick={() => act('lock')}>
                Lock {(a!.amount_lovelace / 1e6).toFixed(0)} test ADA until delivery
              </Btn>
            ) : (
              <p className="text-sm text-slate-400">
                {allSigned
                  ? 'Waiting for the buyer to lock the payment.'
                  : 'Opens once all three companies have signed.'}
              </p>
            )}
          </Card>

          <Card n={3} title="Handovers" done={!!delivered?.anchor_tx && !delivered?.disputed_at}>
            <ol className="relative ml-2 border-l-2 border-line/70 space-y-4">
              {s?.handovers.map((h, i, all) => {
                const mine = role === h.from || role === h.to;
                const myDone = (role === h.from && h.from_at) || (role === h.to && h.to_at);
                const otherDone = role === h.from ? !!h.to_at : !!h.from_at;
                const prevClosed =
                  i === 0 || !!((all[i - 1].from_at && all[i - 1].to_at) || all[i - 1].disputed_at); // custody goes in order
                const open = mine && !myDone && !h.disputed_at && prevClosed && !!a?.lock_tx;
                return (
                  <li
                    key={h.id}
                    className={`relative pl-5 text-sm space-y-1 ${open ? 'rounded-r-lg bg-ice/5 py-2 pr-2' : ''}`}
                  >
                    <span
                      aria-hidden
                      className={`absolute -left-[0.45rem] top-1.5 h-3 w-3 rounded-full ring-4 ring-panel ${
                        h.disputed_at
                          ? 'bg-warn'
                          : h.anchor_tx
                            ? 'bg-ok'
                            : h.from_at || h.to_at
                              ? 'bg-ice'
                              : 'bg-line'
                      }`}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className={h.anchor_tx || open ? 'text-foreground' : 'text-slate-300'}>
                        {h.label}
                        {h.disputed_at && <span className="ml-2 text-xs text-warn">disputed</span>}
                      </span>
                      {open && (
                        <span className="flex gap-2">
                          {otherDone && h.from !== h.to && (
                            <button
                              className="rounded-lg border border-warn/60 px-3 py-1 text-xs text-warn"
                              onClick={() => {
                                setRefusing(refusing === h.id ? null : h.id);
                                setReason('');
                              }}
                            >
                              Refuse
                            </button>
                          )}
                          {h.id === 'sealed' && role === 'seller' && !h.report && (
                            <input
                              value={seal}
                              onChange={(e) => setSeal(e.target.value.toUpperCase())}
                              maxLength={20}
                              placeholder="Seal no."
                              aria-label="Container seal number"
                              className="w-28 rounded-lg border border-line bg-deep px-2 py-1 text-xs num"
                            />
                          )}
                          <Btn
                            small
                            busy={
                              busy?.includes(`"stage":"${h.id}"`) && busy.startsWith('handover')
                            }
                            onClick={() =>
                              act('handover', {
                                stage: h.id,
                                ...(h.id === 'sealed' ? { sealNo: seal } : {}),
                              })
                            }
                          >
                            Confirm
                          </Btn>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {PARTIES[h.from].name}
                      {h.from !== h.to ? ` → ${PARTIES[h.to].name}` : ''}
                      {h.from_at ? ' · handed over' : ''}
                      {h.to_at && h.from !== h.to ? ' · received' : ''}
                    </p>
                    {open && refusing === h.id && (
                      <form
                        className="flex flex-col sm:flex-row gap-2 pt-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          act('dispute', { stage: h.id, reason }).then(() => setRefusing(null));
                        }}
                      >
                        <input
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          maxLength={200}
                          required
                          placeholder="Why? e.g. seal number does not match, cartons soft"
                          aria-label="Reason for refusing"
                          className="flex-1 rounded-lg border border-line bg-deep px-3 py-1.5 text-xs"
                        />
                        <button
                          className="rounded-lg bg-warn text-background px-3 py-1.5 text-xs font-medium"
                          disabled={!!busy}
                        >
                          👆 Refuse with fingerprint
                        </button>
                      </form>
                    )}
                    {h.disputed_at && (
                      <p className="text-xs text-warn">
                        Disputed by the {PARTIES[h.disputed_by!].name.toLowerCase()}: &ldquo;
                        {h.dispute_reason}&rdquo;. The sensor record stays as it is, and the payment
                        can still be settled.
                      </p>
                    )}
                    {h.id === 'delivered' &&
                      sealNo &&
                      !h.to_at &&
                      (role === 'buyer' || role === 'forwarder') && (
                        <p className="text-xs text-slate-300">
                          Check the door seal before confirming: it should read{' '}
                          <span className="num text-ice">{sealNo}</span>, as recorded at packing.
                        </p>
                      )}
                    {h.report && (
                      <p className="text-xs text-slate-400">
                        {h.report.seal_no ? (
                          <>
                            Seal{' '}
                            <span className="num text-slate-200">{String(h.report.seal_no)}</span>
                            .{' '}
                          </>
                        ) : null}
                        At handover the cargo was {String(h.report.trusted_temp_c ?? '–')} °C,
                        condition {String(h.report.quality_band)}.{' '}
                        {h.anchor_tx ? (
                          <>
                            Recorded for good. <TxLink tx={h.anchor_tx} />
                          </>
                        ) : (h.from_at && h.to_at) || h.disputed_at ? (
                          <span className="text-warn">Recording…</span>
                        ) : null}{' '}
                        <span className="proof hash">
                          {String(h.report.readings)} signed readings, report hash{' '}
                          {h.report_hash?.slice(0, 12)}…
                        </span>
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card n={4} title="Inspection and payment" done={!!a?.settle_tx} keepOpen>
            <MidnightProofs p={s?.midnight} />
            {a?.settle_tx && a.settle && (
              <div className="space-y-1">
                <p className="text-3xl num text-ice">
                  {a.settle.pct}% <span className="text-base text-slate-400">to the seller</span>
                </p>
                <p className="text-sm">
                  {a.settle.seller_ada} test ADA went to the seller and {a.settle.buyer_ada} back to
                  the buyer, exactly as the terms said. <TxLink tx={a.settle_tx} />{' '}
                  <span className="proof">
                    Voyage summary signed by{' '}
                    {a.settle.signers && (a.settle.witnessLevel ?? 3) < 3
                      ? a.settle.signers.join(', ')
                      : `sensors ${a.settle.nodes.split('').join(', ')}`}
                    .
                  </span>
                </p>
              </div>
            )}
            {!a?.settle_tx && s?.summary && (
              <div className="space-y-1 text-sm">
                <p>
                  {s.summary.degreeMinutes === 0
                    ? 'The cargo was never too warm.'
                    : `The cargo was too warm for a while (${feelShort(s.summary.degreeMinutes)}).`}{' '}
                  Warmest:{' '}
                  <span className="num">{(s.summary.maxTempCenti / 100).toFixed(1)} °C</span>.
                </p>
                <p className="text-slate-400">
                  {lowLevel
                    ? s.summary.sigs.length >= 2
                      ? `The ${s.witness.name.toLowerCase()} summary is signed by Beluga's bridge and confirmed by ${s.summary.sigs
                          .filter((x) => x.node !== 'bridge')
                          .map((x) => `the ${x.node}`)
                          .join(' and ')}.`
                      : `Beluga's bridge signed the summary from the ${s.witness.name.toLowerCase()} record. The forwarder or the buyer checks it and confirms with a fingerprint.`
                    : s.summary.sigs.length >= 2
                      ? 'The sensors have confirmed the voyage summary.'
                      : 'Waiting for the sensors to confirm the voyage summary (2 of 3 needed)…'}
                </p>
                <p className="proof text-xs text-slate-500">
                  {s.summary.degreeMinutes} degree-minutes, {s.summary.count}{' '}
                  {lowLevel ? 'rows of the agreed record' : 'readings'}, signed by{' '}
                  {lowLevel ? '' : 'sensors '}
                  {s.summary.sigs.map((x) => x.node).join(', ') || 'none yet'}.
                </p>
                {lowLevel &&
                  (role === 'forwarder' || role === 'buyer') &&
                  !s.summary.sigs.some((x) => x.node === role) && (
                    <Btn
                      busy={busy?.startsWith('confirm-summary')}
                      onClick={() => act('confirm-summary')}
                    >
                      I checked the {s.witness.name.toLowerCase()} record: confirm the summary
                    </Btn>
                  )}
              </div>
            )}
            {!a?.settle_tx &&
              !s?.summary &&
              delivered?.anchor_tx &&
              (role === 'buyer' || role === 'seller') && (
                <Btn busy={busy?.startsWith('close')} onClick={() => act('close')}>
                  {lowLevel
                    ? `Close voyage and sum up the ${s?.witness.name.toLowerCase()} record`
                    : 'Close voyage and ask the sensors to confirm'}
                </Btn>
              )}
            {s?.statement && (a?.lock_tx || a?.settle_tx) ? (
              <Settlement
                st={s.statement}
                role={role}
                busy={busy}
                act={act}
                canRelease={!!(s.summary && s.summary.sigs.length >= 2 && a?.lock_tx)}
              />
            ) : (
              !a?.settle_tx &&
              !s?.summary &&
              !delivered?.anchor_tx && (
                <p className="text-sm text-slate-400">Opens after delivery is confirmed.</p>
              )
            )}
          </Card>
        </div>

        {/* Side column: things you use at any step, so the steps on the left stay one clear sequence. */}
        <aside className="space-y-4 min-w-0 lg:sticky lg:top-4">
          {(role === 'seller' || role === 'buyer' || role === 'forwarder') && (
            <WalletCard locked={!!a} />
          )}
          {s && role !== 'insurer' && (
            <ManualReadings
              role={role}
              readings={s.manual ?? []}
              decides={s.witness?.level === 0}
              busy={busy}
              act={act}
            />
          )}
          {role !== 'insurer' && <LoggerUpload container={container} />}
          <EvidencePanel container={container} />
        </aside>
      </div>
    </main>
  );
}

/** Which record decides the payout, and how far it must be trusted (the witness ladder). */
function WitnessBadge({ w }: { w: Ship['witness'] }) {
  return (
    <div className="rounded-lg border border-line p-3 text-xs space-y-1">
      <p className="text-slate-200">
        <span className="num text-ice">Level {w.level}</span> · The payout follows the{' '}
        {w.name.toLowerCase()} record{' '}
        <span className="text-slate-500">({w.strength.toLowerCase()} evidence)</span>
      </p>
      <p className="text-slate-400">
        {w.source}. You trust {w.trust}.{w.rows !== null && ` ${w.rows} rows so far.`}
      </p>
    </div>
  );
}

/** Degree-minutes in words: 30 is "1 °C too warm for 30 min". */
function feelShort(dm: number) {
  if (dm <= 0) return 'never too warm';
  return dm < 120 ? `1 °C too warm for ${dm} min` : `1 °C too warm for ${+(dm / 60).toFixed(1)} h`;
}

/** The four stages as one row of numbered steps: done, current (the first not done) and still to come. */
function Stepper({ steps }: { steps: { label: string; done: boolean }[] }) {
  const current = steps.findIndex((x) => !x.done);
  return (
    <ol className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-0" aria-label="Progress">
      {steps.map((st, i) => {
        const now = i === current;
        return (
          <li
            key={i}
            className="flex items-center sm:flex-1 sm:last:flex-none"
            aria-current={now ? 'step' : undefined}
          >
            <span
              className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm ${
                now ? 'bg-ice/15 text-ice' : st.done ? 'text-foreground' : 'text-slate-500'
              }`}
            >
              <span
                className={`h-7 w-7 shrink-0 rounded-full grid place-items-center text-xs font-semibold num ${
                  st.done
                    ? 'bg-ok text-background'
                    : now
                      ? 'bg-ice text-background'
                      : 'border border-line'
                }`}
              >
                {st.done ? '✓' : i + 1}
              </span>
              <span className="whitespace-nowrap">{st.label}</span>
            </span>
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={`hidden sm:block mx-2 h-0.5 flex-1 rounded ${st.done ? 'bg-ok/60' : 'bg-line'}`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** A step of the shipment. Finished steps fold to one line (tap to reopen), so the current step stays in view. */
function Card({
  n,
  title,
  done,
  keepOpen,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  keepOpen?: boolean;
  children: React.ReactNode;
}) {
  const head = (
    <span className="flex items-center gap-2">
      <span
        className={`h-7 w-7 shrink-0 rounded-full grid place-items-center text-xs font-semibold ${done ? 'bg-ok text-background' : 'border border-line text-slate-400'}`}
      >
        {done ? '✓' : n}
      </span>
      {title}
    </span>
  );
  if (done && !keepOpen)
    return (
      <details className="panel group px-4 py-3">
        <summary className="flex list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <h2 className="text-base">{head}</h2>
          <span className="text-xs text-slate-400 group-open:hidden">Done, show</span>
          <span className="hidden text-xs text-slate-400 group-open:inline">Hide</span>
        </summary>
        <div className="mt-3 space-y-3">{children}</div>
      </details>
    );
  return (
    <section className={`panel p-4 md:p-5 space-y-3`}>
      <h2>{head}</h2>
      {children}
    </section>
  );
}

function Btn({
  children,
  onClick,
  busy,
  small,
}: {
  children: React.ReactNode;
  onClick: () => void;
  busy?: boolean;
  small?: boolean;
}) {
  return (
    <button
      disabled={busy}
      onClick={onClick}
      className={`rounded-lg bg-ice text-background font-medium disabled:opacity-50 ${small ? 'px-3 py-1 text-xs' : 'px-4 py-2.5 text-sm w-full sm:w-auto'}`}
    >
      {busy ? (
        <>
          <span className="spinner mr-2" aria-hidden />
          Waiting for your confirmation…
        </>
      ) : (
        <>👆 {children}</>
      )}
    </button>
  );
}

function TxLink({ tx }: { tx: string }) {
  if (tx === 'offline')
    return <span className="text-xs text-warn">(test mode: not on the blockchain)</span>;
  return (
    <a className="text-ice underline text-xs" href={TX + tx} target="_blank" rel="noreferrer">
      See the public record
    </a>
  );
}
