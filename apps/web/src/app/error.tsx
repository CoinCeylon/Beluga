'use client';
import { useEffect } from 'react';

/** Shown instead of a blank page when a screen fails to render. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16 space-y-4">
      <h1 className="text-2xl">Something went wrong on this screen</h1>
      <p className="text-sm text-slate-300">
        Nothing was signed or paid by this error. Try again; if it keeps happening, tell the
        operator and quote this reference:{' '}
        <span className="num text-ice">{error.digest ?? 'none'}</span>.
      </p>
      <button
        onClick={reset}
        className="rounded-lg bg-ice px-4 py-2 text-sm font-medium text-background"
      >
        Try again
      </button>
    </main>
  );
}
