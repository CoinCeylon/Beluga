'use client';
import { checkInvite, enrol, me, signIn } from '@/lib/fingerprint';
import { useEffect, useState } from 'react';

const HOME: Record<string, string> = {
  operator: '/operator',
  insurer: '/insurer',
  seller: '/shipment',
  forwarder: '/shipment',
  buyer: '/shipment',
};

export function SignIn({
  next,
  code: initialCode,
  firstRun,
}: {
  next: string | null;
  code: string;
  firstRun: boolean;
}) {
  const [code, setCode] = useState(initialCode);
  const [invite, setInvite] = useState<{ roleName: string; org: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const go = async () => {
    const { account } = await me();
    location.href = next && next.startsWith('/') ? next : (HOME[account?.role ?? ''] ?? '/');
  };

  // "me" also makes sure the operator setup code exists on a fresh install.
  useEffect(() => {
    me().catch(() => {});
    if (initialCode)
      checkInvite(initialCode)
        .then(setInvite)
        .catch((e) => setErr(e.message));
  }, [initialCode]);

  const run = (f: () => Promise<unknown>) => async () => {
    setErr(null);
    setBusy(true);
    try {
      await f();
      await go();
    } catch (e) {
      const m = (e as Error).message;
      setErr(
        /NotAllowed|cancel|timed out/i.test(m)
          ? 'The fingerprint request was cancelled. Try again.'
          : m
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-md px-4 py-12 space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl">🐋 Sign in to Beluga</h1>
        <p className="text-sm text-slate-400">
          Each company has its own account. You only see and sign your own steps.
        </p>
      </header>

      {firstRun && (
        <p className="panel border-warn/50 p-4 text-sm">
          First start: nobody runs this site yet. The operator setup code is printed in the terminal
          running the app (or set it with <span className="num">BELUGA_OPERATOR_CODE</span>). Enter
          it below as an invite code.
        </p>
      )}
      <section className="panel p-5 space-y-3">
        <h2>I already have an account</h2>
        <p className="text-sm text-slate-400">
          Use the fingerprint, face or PIN you set up on this phone or computer.
        </p>
        <button
          disabled={busy}
          onClick={run(signIn)}
          className="w-full rounded-lg bg-ice/15 px-4 py-2.5 text-ice disabled:opacity-50"
        >
          Sign in with fingerprint
        </button>
      </section>

      <section className="panel p-5 space-y-3">
        <h2>I have an invite code</h2>
        <p className="text-sm text-slate-400">
          The operator sends each company a one-time code. Use it once on each device you want to
          sign in with.
        </p>
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setInvite(null);
            }}
            placeholder="ABCD-EFGH"
            aria-label="Invite code"
            className="flex-1 rounded-lg border border-line bg-deep px-3 py-2 num tracking-widest"
          />
          <button
            disabled={busy || code.replace(/[^A-Z0-9]/gi, '').length < 8}
            onClick={async () => {
              setErr(null);
              try {
                setInvite(await checkInvite(code));
              } catch (e) {
                setErr((e as Error).message);
              }
            }}
            className="rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-50"
          >
            Check
          </button>
        </div>
        {invite && (
          <div className="space-y-2">
            <p className="text-sm">
              This code is for <b>{invite.org}</b> ({invite.roleName}).
            </p>
            <button
              disabled={busy}
              onClick={run(() => enrol(code))}
              className="w-full rounded-lg bg-ice/15 px-4 py-2.5 text-ice disabled:opacity-50"
            >
              Set up my fingerprint
            </button>
          </div>
        )}
      </section>
      {err && (
        <p className="text-sm text-bad" role="alert">
          {err}
        </p>
      )}
    </main>
  );
}
