'use client';
import { useDialogs } from '@/components/Dialogs';
import type { SimControl } from '@/lib/types';

const SCENARIOS: { id: SimControl['scenario']; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normal voyage', hint: 'Reefer holds −22 °C' },
  { id: 'door_open', label: 'Open the door', hint: 'Short spike at port' },
  {
    id: 'compressor_weak',
    label: 'Compressor weakening',
    hint: 'Slow warming: alert before the limit',
  },
  { id: 'compressor_fail', label: 'Compressor fails', hint: 'Real excursion' },
];
const FAULTS: { id: SimControl['fault']; label: string }[] = [
  { id: 'none', label: 'All honest' },
  { id: 'tamper', label: 'Tamper with C' },
  { id: 'dead', label: 'Switch off sensor C' },
];

export function SimPanel({
  container,
  control,
  onChange,
}: {
  container: string;
  control: SimControl | null;
  onChange: (c: SimControl) => void;
}) {
  const set = async (patch: Partial<SimControl>) => {
    const res = await fetch('/api/sim/control', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ container, ...patch }),
    });
    onChange(await res.json());
  };
  const dialogs = useDialogs();
  const reset = async (preset: 'failure' | undefined, question: string) => {
    const ok = await dialogs.confirm({
      title: preset === 'failure' ? 'Start a failure voyage?' : 'Start a new voyage?',
      message: question,
      confirmLabel: 'Start again',
      danger: true,
    });
    if (!ok) return;
    await fetch('/api/sim/reset', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ container, preset }),
    });
    const res = await fetch(`/api/sim/control?container=${container}`);
    onChange(await res.json());
  };
  const btn = (active: boolean) =>
    `rounded-lg border px-3 py-2 text-left text-sm transition ${active ? 'border-ice bg-ice/10 text-ice' : 'border-line hover:border-slate-500'}`;

  return (
    <div className="panel p-4 space-y-4">
      <div>
        <h2>Demo control</h2>
        <p className="text-xs text-slate-500">
          Only you (the operator) see this. It drives the simulated sensors; real sensors ignore it.
        </p>
      </div>
      <div className="grid gap-2">
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            className={btn(control?.scenario === s.id)}
            onClick={() => set({ scenario: s.id })}
          >
            {s.label} <span className="block text-xs text-slate-500">{s.hint}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {FAULTS.map((f) => (
          <button
            key={f.id}
            className={btn(control?.fault === f.id) + ' text-xs'}
            onClick={() => set({ fault: f.id })}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-sm">
        <button
          className={btn(!!control?.offline) + ' flex-1'}
          onClick={() => set({ offline: !control?.offline })}
        >
          {control?.offline ? 'Reconnect at port' : 'Lose signal at sea'}
        </button>
        <button
          className={btn(!!control?.paused)}
          onClick={() => set({ paused: !control?.paused })}
        >
          {control?.paused ? '▶' : '❚❚'}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          className="rounded-lg border border-line px-3 py-2 text-xs text-slate-400 hover:border-bad hover:text-bad"
          onClick={() =>
            reset(undefined, 'This clears the demo data for this container. Accounts stay.')
          }
        >
          Start a new voyage
        </button>
        <button
          className="rounded-lg border border-line px-3 py-2 text-xs text-slate-400 hover:border-bad hover:text-bad"
          onClick={() =>
            reset(
              'failure',
              'This clears the demo data for this container. The compressor then dies at sea on day 4, so the refund case plays out.'
            )
          }
        >
          Start a failure voyage
        </button>
      </div>
      {control?.failAtDay ? (
        <p className="text-xs text-warn">
          Failure voyage: normal until day {control.failAtDay}, then the compressor dies. Confirm
          the Colombo handovers before then.
        </p>
      ) : null}
      <label className="block text-xs text-slate-400">
        Speed: <span className="num">{control?.speed ?? 30}</span> voyage minutes per tick
        <input
          type="range"
          min={5}
          max={240}
          step={5}
          value={control?.speed ?? 30}
          onChange={(e) => set({ speed: Number(e.target.value) })}
          className="w-full accent-sky-400"
        />
      </label>
    </div>
  );
}
