'use client';
import { PARTIES, type Role } from '@/lib/roles';
import { localTime, TZ_LABEL } from '@/lib/time';
import { useState } from 'react';

export type ManualReading = {
  id: number;
  ts: string;
  tempC: number;
  note: string | null;
  by: string;
  countersignedBy: string | null;
};

const org = (r: string) => PARTIES[r as Role]?.org ?? r;

/**
 * Level 0 of the witness ladder: a reading typed from the reefer's display, confirmed with a fingerprint, that a
 * different company countersigns. Only countersigned readings join the record.
 */
export function ManualReadings({
  role,
  readings,
  decides,
  busy,
  act,
}: {
  role: Role | 'operator';
  readings: ManualReading[];
  decides: boolean;
  busy: string | null;
  act: (action: string, extra?: object) => Promise<void>;
}) {
  const [temp, setTemp] = useState('');
  const [note, setNote] = useState('');
  const canAct = role === 'seller' || role === 'forwarder' || role === 'buyer';
  const input = 'rounded-lg border border-line bg-deep px-3 py-2 text-sm';

  return (
    <section className="panel p-5 space-y-3">
      <h2>Manual readings from the reefer display</h2>
      <p className="text-sm text-slate-400">
        For a container with no logger file and no telematics. Type what the reefer&apos;s display
        shows; another company countersigns it with a fingerprint.{' '}
        {decides
          ? 'In this shipment, countersigned readings decide the payout (level 0).'
          : 'In this shipment they are a second witness beside the agreed record.'}
      </p>
      {canAct && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await act('manual-reading', { tempC: Number(temp.replace(',', '.')), note });
            setTemp('');
            setNote('');
          }}
        >
          <label className="space-y-1">
            <span className="block text-xs text-slate-400">Display reads (°C)</span>
            <input
              className={input + ' num w-28'}
              inputMode="decimal"
              placeholder="-21.5"
              value={temp}
              onChange={(e) => setTemp(e.target.value)}
              required
              pattern="-?[0-9]+([.,][0-9])?"
            />
          </label>
          <label className="space-y-1 flex-1 min-w-40">
            <span className="block text-xs text-slate-400">Note (optional)</span>
            <input
              className={input + ' w-full'}
              maxLength={120}
              placeholder="Return air, checked at 06:00 round"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button
            disabled={!!busy}
            className="rounded-lg bg-ice/15 px-4 py-2 text-sm text-ice disabled:opacity-50"
          >
            {busy?.startsWith('manual-reading') ? 'Waiting for fingerprint…' : '👆 Add reading'}
          </button>
        </form>
      )}
      {readings.length > 0 && (
        <ul className="divide-y divide-line text-sm">
          {readings.map((r) => (
            <li key={r.id} className="py-2 flex flex-wrap items-center gap-3">
              <span className="num text-ice w-16">{r.tempC.toFixed(1)} °C</span>
              <span className="num text-xs text-slate-500">
                {localTime(r.ts)} {TZ_LABEL}
              </span>
              <span className="flex-1 min-w-0 text-xs text-slate-400">
                by {org(r.by)}
                {r.note ? ` · ${r.note}` : ''}
                {r.countersignedBy ? ` · countersigned by ${org(r.countersignedBy)}` : ''}
              </span>
              {r.countersignedBy ? (
                <span className="text-xs text-ok">✓ counts</span>
              ) : canAct && r.by !== role ? (
                <button
                  disabled={!!busy}
                  onClick={() => act('countersign-reading', { readingId: r.id })}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  👆 Countersign
                </button>
              ) : (
                <span className="text-xs text-slate-500">waiting for a countersign</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
