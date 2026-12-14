'use client';
import { useDialogs } from '@/components/Dialogs';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

type Acc = { id: string; role: string; org: string; created_at: string; devices: number };
type Inv = {
  code: string;
  role: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
};
const ROLES = [
  ['seller', 'Seller'],
  ['forwarder', 'Freight forwarder'],
  ['buyer', 'Buyer'],
  ['insurer', 'Insurer'],
  ['operator', 'Another operator device'],
] as const;
const day = (ts: string) => ts.slice(0, 10);

export function Operator({ myId }: { myId: string }) {
  const [data, setData] = useState<{ accounts: Acc[]; invites: Inv[] } | null>(null);
  const [fresh, setFresh] = useState<{ code: string; role: string } | null>(null);
  const dialogs = useDialogs();
  const load = useCallback(async () => {
    const r = await fetch('/api/operator');
    if (r.ok) setData(await r.json());
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const post = async (body: object) => {
    const r = await fetch('/api/operator', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok) toast.error(j.error ?? 'That did not work. Try again.');
    await load();
    return j;
  };
  const link = (code: string) =>
    `${typeof location === 'undefined' ? '' : location.origin}/signin?code=${code}`;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 lg:px-8 py-6 space-y-4">
      <header>
        <h1 className="text-3xl">Companies and access</h1>
        <p className="text-sm text-slate-400">
          Invite each company with a one-time code. They set up their own fingerprint; nobody else
          can act for them. Codes expire after 7 days.
        </p>
      </header>

      <section className="panel p-4 space-y-3">
        <h2>Invite a company</h2>
        <div className="flex flex-wrap gap-2">
          {ROLES.map(([r, name]) => (
            <button
              key={r}
              onClick={async () => {
                const j = await post({ action: 'invite', role: r });
                if (j.code) {
                  setFresh({ code: j.code, role: name });
                  toast.success(`Invite code ready for the ${name}`);
                }
              }}
              className="rounded-lg border border-line px-3 py-1.5 text-sm"
            >
              {name}
            </button>
          ))}
        </div>
        {fresh && (
          <div className="rounded-lg border border-ice/40 p-3 text-sm space-y-1">
            <p>
              Invite code for the {fresh.role}:{' '}
              <b className="num text-lg text-ice tracking-widest">{fresh.code}</b>
            </p>
            <p className="text-slate-400">
              Send them this code or link (it works once):{' '}
              <span className="num break-all">{link(fresh.code)}</span>
            </p>
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(link(fresh.code))
                  .then(() => toast.success('Invite link copied'))
                  .catch(() => toast.error('Could not copy. Select the link and copy it instead.'))
              }
              className="rounded-lg border border-line px-3 py-1 text-xs hover:border-ice"
            >
              Copy link
            </button>
          </div>
        )}
      </section>

      <section className="panel p-4 space-y-2">
        <h2>Accounts</h2>
        <ul className="text-sm divide-y divide-line">
          {data?.accounts.map((a) => (
            <li key={a.id} className="py-2 flex items-center justify-between gap-3">
              <span>
                <b>{a.org}</b>{' '}
                <span className="text-slate-400">
                  · {a.role} · {a.devices} device{a.devices === 1 ? '' : 's'} · since{' '}
                  {day(a.created_at)}
                </span>
              </span>
              {a.id !== myId && a.role !== 'operator' && (
                <button
                  onClick={async () => {
                    const ok = await dialogs.confirm({
                      title: `Remove access for ${a.org}?`,
                      message: 'Their devices are signed out and they must be invited again.',
                      confirmLabel: 'Remove access',
                      danger: true,
                    });
                    if (ok) post({ action: 'revoke', accountId: a.id });
                  }}
                  className="rounded-lg border border-bad/50 px-2 py-1 text-xs text-bad"
                >
                  Remove access
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-4 space-y-2">
        <h2>Recent invite codes</h2>
        <ul className="text-xs space-y-1 num">
          {data?.invites.map((i) => (
            <li key={i.code}>
              {i.code} · {i.role} ·{' '}
              {i.used_at
                ? `used ${day(i.used_at)}`
                : i.expires_at < new Date().toISOString()
                  ? 'expired'
                  : `open until ${day(i.expires_at)}`}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
