'use client';
import { availableWallets, walletEnrol, walletSignIn } from '@/lib/cardano';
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
  const [wallets, setWallets] = useState<{ id: string; name: string; icon: string }[]>([]);

  const go = async () => {
    const { account } = await me();
    location.href = next && next.startsWith('/') ? next : (HOME[account?.role ?? ''] ?? '/');
  };

  // "me" also makes sure the operator setup code exists on a fresh install.
  useEffect(() => {
    // Wallet extensions inject window.cardano shortly after the page loads.
    const t = setTimeout(() => setWallets(availableWallets()), 400);
    me().catch(() => {});
    if (initialCode)
      checkInvite(initialCode)
        .then(setInvite)
        .catch((e) => setErr(e.message));
    return () => clearTimeout(t);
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
          : /declin|reject|refused|user/i.test(m) && m.length < 80
            ? 'The wallet request was cancelled. Try again.'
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
          Use the fingerprint, face or PIN you set up on this phone or computer, or the Cardano
          wallet your company linked.
        </p>
        <button
          disabled={busy}
          onClick={run(signIn)}
          className="w-full rounded-lg bg-ice/15 px-4 py-2.5 text-ice disabled:opacity-50"
        >
          Sign in with fingerprint
        </button>
        <WalletButtons
          wallets={wallets}
          busy={busy}
          verb="Sign in with"
          onPick={(id) => run(() => walletSignIn(id))()}
        />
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
            <WalletButtons
              wallets={wallets}
              busy={busy}
              verb="Or set up with"
              onPick={(id) => run(() => walletEnrol(code, id))()}
              note="The wallet then also pays and gets paid for your company."
            />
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

/** The second option beside a fingerprint: any Cardano wallet extension in this browser (Lace, Eternl, ...). */
function WalletButtons({
  wallets,
  busy,
  verb,
  onPick,
  note,
}: {
  wallets: { id: string; name: string; icon: string }[];
  busy: boolean;
  verb: string;
  onPick: (id: string) => void;
  note?: string;
}) {
  if (!wallets.length)
    return (
      <p className="text-xs text-slate-400">
        Or use a Cardano wallet: install Lace or Eternl in this browser, switch it to Preprod, and
        reload.
      </p>
    );
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        {wallets.map((w) => (
          <button
            key={w.id}
            disabled={busy}
            onClick={() => onPick(w.id)}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm hover:border-ice disabled:opacity-50"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {w.icon && <img src={w.icon} alt="" className="h-5 w-5" />}
            {verb} {w.name}
          </button>
        ))}
      </div>
      {note && <p className="text-xs text-slate-400">{note}</p>}
    </div>
  );
}
