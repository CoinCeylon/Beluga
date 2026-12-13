'use client';
import { useState } from 'react';
import { toast } from 'sonner';

/** Add the file from a USB data logger (many exporters already pack one): it goes in the record as a second witness. */
export function LoggerUpload({ container }: { container: string }) {
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/integrations/logger?container=${container}&name=${encodeURIComponent(file.name)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'text/csv' },
          body: await file.text(),
        }
      );
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      toast.success(
        `Added ${j.rows} readings from ${file.name}${j.duplicates ? ` (${j.duplicates} were already there)` : ''}.`
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel p-4 space-y-2">
      <h2>Add a data logger file</h2>
      <p className="text-sm text-slate-300">
        If a USB temperature logger travelled with the cargo, add its export here. It is kept beside
        the three sensors as a second witness and does not change their vote.
      </p>
      <label className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ice cursor-pointer">
        <input
          type="file"
          accept=".csv,.txt,text/csv"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = '';
          }}
        />
        {busy ? 'Adding…' : 'Choose a CSV file'}
      </label>
      <p className="text-xs text-slate-500">
        One reading per line: time, then temperature in °C. For example{' '}
        <span className="hash">2026-12-01T06:00Z,-21.8</span>
      </p>
    </section>
  );
}
