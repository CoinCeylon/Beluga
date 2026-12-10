'use client';
import { useState } from 'react';

type Check = { name: string; ok: boolean; detail: string };

/** Lets any party (insurer included) download the evidence pack and see it re-checked. */
export default function EvidencePanel({ container }: { container: string }) {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const res = await fetch(`/api/evidence/${container}?check=1`);
      setChecks(((await res.json()) as { checks: Check[] }).checks);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel p-4 space-y-3">
      <h2>Check the record</h2>
      <p className="text-sm text-slate-400">
        The whole shipment record in one file: every reading, every confirmation and every handover.
        Anyone can check it, now or years later, without having to trust this website.
        <span className="proof">
          {' '}
          Offline check:{' '}
          <code className="text-xs text-slate-300">
            pnpm verify-evidence beluga-evidence-{container}.json --online
          </code>
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <a
          href={`/api/evidence/${container}`}
          className="rounded-lg border border-line px-4 py-2 text-sm text-ice"
        >
          Download the record
        </a>
        <button
          onClick={run}
          disabled={busy}
          className="rounded-lg bg-ice text-background px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {busy ? 'Checking…' : 'Check it now'}
        </button>
      </div>
      {checks && (
        <ul className="space-y-1 text-xs">
          {checks.map((c) => (
            <li key={c.name} className="flex gap-2">
              <span className={c.ok ? 'text-ok' : 'text-bad'}>{c.ok ? '✓' : '✗'}</span>
              <span>
                <b className="text-slate-200">{c.name}</b>{' '}
                <span className="text-slate-400">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
