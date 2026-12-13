'use client';
import { availableWallets, linkWallet, unlinkWallet } from '@/lib/cardano';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

const short = (a: string) => `${a.slice(0, 12)}…${a.slice(-6)}`;

/** A company chooses whether it pays and gets paid from its own wallet, or from the demo wallet Beluga holds for it. */
export function WalletCard({ locked }: { locked: boolean }) {
  const [wallet, setWallet] = useState<{ address: string } | null | undefined>(undefined);
  const [chainOn, setChainOn] = useState(false);
  const [found, setFound] = useState<{ id: string; name: string; icon: string }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/wallet')
      .then((r) => r.json())
      .then((j) => {
        setWallet(j.wallet ?? null);
        setChainOn(!!j.chainEnabled);
      });
    // Wallet extensions inject window.cardano shortly after the page loads.
    const t = setTimeout(() => setFound(availableWallets()), 400);
    return () => clearTimeout(t);
  }, []);

  async function run(fn: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
    } catch (e) {
      toast.error((e as Error)?.message || 'The wallet said no');
    } finally {
      setBusy(false);
    }
  }

  if (wallet === undefined) return null;
  return (
    <section className="panel p-4 space-y-2" aria-labelledby="wallet-h">
      <h2 id="wallet-h">Your payment wallet</h2>
      {wallet ? (
        <>
          <p className="text-sm">
            Payments for your company use your own wallet{' '}
            <span className="hash text-ice" title={wallet.address}>
              {short(wallet.address)}
            </span>
            . Your wallet asks you before anything is signed, and you can sign in with it instead of
            a fingerprint.
          </p>
          {locked ? (
            <p className="text-xs text-slate-400">
              This shipment's terms already name this wallet, so it can't be changed for this
              shipment.
            </p>
          ) : (
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await unlinkWallet();
                  setWallet(null);
                }, "Switched to Beluga's demo wallet")
              }
              className="rounded-lg border border-line px-3 py-1.5 text-sm text-slate-300 hover:border-ice"
            >
              Use Beluga's demo wallet instead
            </button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-slate-300">
            Right now Beluga's demo wallet signs for your company. To pay and get paid from your own
            wallet, link it here before the terms are agreed.
          </p>
          {!chainOn && (
            <p className="text-xs text-warn">
              Test mode is on, so no real payment is made either way.
            </p>
          )}
          {locked ? (
            <p className="text-xs text-slate-400">
              This shipment's terms are already agreed with the demo wallet.
            </p>
          ) : found.length ? (
            <div className="flex flex-wrap gap-2">
              {found.map((w) => (
                <button
                  key={w.id}
                  disabled={busy}
                  onClick={() =>
                    run(
                      async () => setWallet({ address: await linkWallet(w.id) }),
                      `${w.name} linked. Payments now use your own wallet.`
                    )
                  }
                  className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ice"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {w.icon && <img src={w.icon} alt="" className="h-5 w-5" />}Link {w.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              No Cardano wallet found in this browser. Install Lace or Eternl, switch it to the
              Preprod test network, and reload.
            </p>
          )}
        </>
      )}
    </section>
  );
}
