'use client';
import { useEffect, useState } from 'react';

/** Shows or hides hashes, transaction ids and signatures across the whole app. Off by default. */
export function ProofToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(document.documentElement.dataset.proof === 'on'), []);
  const flip = () => {
    const next = !on;
    setOn(next);
    if (next) document.documentElement.dataset.proof = 'on';
    else delete document.documentElement.dataset.proof;
    try {
      localStorage.setItem('beluga-proof', next ? 'on' : 'off');
    } catch {}
  };
  return (
    <button
      onClick={flip}
      role="switch"
      aria-checked={on}
      className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-ice/60 text-ice' : 'border-line text-slate-400 hover:text-foreground'}`}
    >
      {on ? 'Hide proof details' : 'Show proof details'}
    </button>
  );
}
