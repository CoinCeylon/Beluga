'use client';
import { useState } from 'react';

type Band = { maxDegreeMinutes: number; sellerPct: number };
export type TermsDraft = {
  product: string;
  quantityT: number;
  amountAda: number;
  bands: Band[];
  deadlineDays: number;
  incoterm: 'FOB' | 'CFR' | 'CIF' | 'DAP';
  claimWindowMin: number;
  witnessLevel: 0 | 1 | 2 | 3;
};

// The witness ladder (packages/core/src/witness.ts): which record decides the payout.
const LEVELS: { id: TermsDraft['witnessLevel']; text: string; note: string }[] = [
  {
    id: 3,
    text: 'Level 3: Beluga sensors (strongest)',
    note: 'Three signed sensors in the cargo; 2 of 3 must agree. No single company, Beluga included, can change the record.',
  },
  {
    id: 2,
    text: "Level 2: the reefer unit's telematics",
    note: "The reefer's own supply and return air, sent by the carrier's platform. No new hardware; you trust the carrier's platform.",
  },
  {
    id: 1,
    text: 'Level 1: USB data logger',
    note: 'A logger file uploaded at the destination and hashed on arrival. You trust whoever handled the logger.',
  },
  {
    id: 0,
    text: 'Level 0: manual readings',
    note: 'The crew types the reefer display reading and another company countersigns each one. Weakest: you trust the crew.',
  },
];

const INCOTERMS: { id: TermsDraft['incoterm']; text: string }[] = [
  { id: 'CIF', text: 'CIF: seller pays freight and insurance; risk passes on board' },
  { id: 'CFR', text: 'CFR: seller pays freight; risk passes on board' },
  { id: 'FOB', text: 'FOB: buyer pays freight; risk passes on board' },
  { id: 'DAP', text: 'DAP: seller carries the risk until Rotterdam' },
];
const WINDOWS: { min: number; text: string }[] = [
  { min: 10, text: '10 minutes (rehearsal)' },
  { min: 60, text: '1 hour' },
  { min: 1440, text: '24 hours' },
  { min: 2880, text: '48 hours (usual for frozen fish)' },
  { min: 4320, text: '72 hours' },
];

export const DEFAULT_TERMS: TermsDraft = {
  product: 'Frozen yellowfin tuna loins',
  quantityT: 18,
  amountAda: 50,
  bands: [
    { maxDegreeMinutes: 30, sellerPct: 100 },
    { maxDegreeMinutes: 180, sellerPct: 95 },
    { maxDegreeMinutes: 600, sellerPct: 70 },
  ],
  deadlineDays: 30,
  incoterm: 'CIF',
  claimWindowMin: 2880,
  witnessLevel: 3,
};

// A degree-minute is one minute at one degree over the limit; give people a feel for the size.
const feel = (dm: number) =>
  dm === 0
    ? 'no time over'
    : dm < 60
      ? `about ${dm} min at 1 °C over`
      : `about ${Math.round((dm / 60 / 3) * 10) / 10} h at 3 °C over`;

/** The seller's agreement wizard: product, money, payout bands and deadline, with the rules in plain words. */
export function TermsForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (t: TermsDraft) => void;
}) {
  const [t, setT] = useState<TermsDraft>(DEFAULT_TERMS);
  const set = <K extends keyof TermsDraft>(k: K, v: TermsDraft[K]) => setT({ ...t, [k]: v });
  const setBand = (i: number, k: keyof Band, v: number) =>
    set(
      'bands',
      t.bands.map((b, j) => (j === i ? { ...b, [k]: v } : b))
    );
  const input = 'rounded-lg border border-line bg-deep px-3 py-2 text-sm w-full';

  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(t);
      }}
    >
      <div className="grid sm:grid-cols-3 gap-3">
        <label className="sm:col-span-2 space-y-1">
          <span className="text-xs text-slate-400">Product</span>
          <input
            className={input}
            value={t.product}
            maxLength={60}
            onChange={(e) => set('product', e.target.value)}
            required
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-slate-400">Quantity (t)</span>
          <input
            className={input + ' num'}
            type="number"
            min={0.1}
            max={30}
            step={0.1}
            value={t.quantityT}
            onChange={(e) => set('quantityT', Number(e.target.value))}
            required
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-slate-400">Payment locked by the buyer (test ADA)</span>
          <input
            className={input + ' num'}
            type="number"
            min={2}
            max={200}
            value={t.amountAda}
            onChange={(e) => set('amountAda', Number(e.target.value))}
            required
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-slate-400">Settle within (days)</span>
          <input
            className={input + ' num'}
            type="number"
            min={22}
            max={90}
            value={t.deadlineDays}
            onChange={(e) => set('deadlineDays', Number(e.target.value))}
            required
          />
        </label>
        <label className="sm:col-span-2 space-y-1">
          <span className="text-xs text-slate-400">
            Incoterm (where the risk passes to the buyer)
          </span>
          <select
            className={input}
            value={t.incoterm}
            onChange={(e) => set('incoterm', e.target.value as TermsDraft['incoterm'])}
          >
            {INCOTERMS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.text}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-slate-400">Buyer's inspection window</span>
          <select
            className={input}
            value={t.claimWindowMin}
            onChange={(e) => set('claimWindowMin', Number(e.target.value))}
          >
            {WINDOWS.map((x) => (
              <option key={x.min} value={x.min}>
                {x.text}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-3 space-y-1">
          <span className="text-xs text-slate-400">Which record decides the payout</span>
          <select
            className={input}
            value={t.witnessLevel}
            onChange={(e) =>
              set('witnessLevel', Number(e.target.value) as TermsDraft['witnessLevel'])
            }
          >
            {LEVELS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.text}
              </option>
            ))}
          </select>
          <span className="block text-xs text-slate-500">
            {LEVELS.find((x) => x.id === t.witnessLevel)?.note} The other records are still kept as
            second witnesses.
          </span>
        </label>
        <div className="space-y-1">
          <span className="text-xs text-slate-400">Temperature limit</span>
          <p className="rounded-lg border border-line px-3 py-2 text-slate-300">
            −18 °C <span className="text-xs text-slate-500">(EU Reg. 853/2004)</span>
          </p>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs text-slate-400">
          What the seller gets if the cargo gets too warm. Warmth is counted in degree-minutes: 1 °C
          too warm for 30 minutes is 30.
        </legend>
        {t.bands.map((b, i) => (
          <div key={i} className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2">
            <span className="text-xs text-slate-500">up to</span>
            <input
              aria-label={`Band ${i + 1} degree-minutes`}
              className={input + ' num'}
              type="number"
              min={0}
              value={b.maxDegreeMinutes}
              onChange={(e) => setBand(i, 'maxDegreeMinutes', Number(e.target.value))}
            />
            <span className="text-xs text-slate-500">pays</span>
            <div className="flex items-center gap-1">
              <input
                aria-label={`Band ${i + 1} seller percent`}
                className={input + ' num'}
                type="number"
                min={0}
                max={100}
                value={b.sellerPct}
                onChange={(e) => setBand(i, 'sellerPct', Number(e.target.value))}
              />
              <span>%</span>
            </div>
          </div>
        ))}
        <p className="text-xs text-slate-500">
          More than {t.bands[2].maxDegreeMinutes} pays 0%, and the buyer gets the rest back.
        </p>
      </fieldset>

      <div className="rounded-lg border border-line bg-deep/60 p-3 text-xs text-slate-300 space-y-1">
        <p className="font-medium text-slate-200">In plain words</p>
        <p>
          The buyer locks {t.amountAda} test ADA for {t.quantityT} t of {t.product.toLowerCase()}.
          If it stays at or below −18 °C, the seller gets {t.bands[0].sellerPct}%.
        </p>
        <p>
          Too warm for up to {t.bands[1].maxDegreeMinutes} degree-minutes (
          {feel(t.bands[1].maxDegreeMinutes)}): {t.bands[1].sellerPct}%. Up to{' '}
          {t.bands[2].maxDegreeMinutes} ({feel(t.bands[2].maxDegreeMinutes)}):{' '}
          {t.bands[2].sellerPct}%. Worse: 0%.
        </p>
        <p>
          After delivery the buyer has {WINDOWS.find((x) => x.min === t.claimWindowMin)?.text} to
          inspect the cargo. The buyer can accept and release the payment, or raise a quality claim
          with a surveyor's report. With no claim, the payment is released automatically.
        </p>
        <p>
          Under {t.incoterm}, a loss{' '}
          {t.incoterm === 'DAP'
            ? 'before delivery is the seller’s risk'
            : 'at sea is the buyer’s risk after loading'}
          ; the settlement statement shows who carried each warm spell and where to recover it.
        </p>
        <p>
          {t.witnessLevel === 3
            ? 'The three sensors sign the voyage summary that pays out.'
            : `The ${LEVELS.find((x) => x.id === t.witnessLevel)
                ?.text.split(': ')[1]
                .replace(' (strongest)', '')
                .toLowerCase()} record decides the payout: Beluga signs the summary it computes, and the forwarder or the buyer confirms it with a fingerprint.`}{' '}
          If nobody settles within {t.deadlineDays} days, the seller can collect what the agreed
          record justifies; if the voyage never closes, the buyer can take the money back {15} days
          later.
        </p>
      </div>

      <button
        disabled={busy}
        className="rounded-lg bg-ice text-background font-medium disabled:opacity-50 px-4 py-2.5 text-sm w-full sm:w-auto"
      >
        {busy ? 'Waiting for fingerprint…' : `👆 Propose terms (${t.amountAda} test ADA)`}
      </button>
    </form>
  );
}
