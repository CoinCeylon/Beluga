import { currentAccount, ROLE_NAME } from '@/lib/auth';
import Link from 'next/link';
import { ProofToggle } from './ProofToggle';
import { SignOutButton } from './SignOutButton';
import { Wordmark } from './Wordmark';

export async function Nav({ active }: { active: 'live' | 'shipment' | 'insurer' | 'operator' }) {
  const me = await currentAccount();
  const cls = (on: boolean) =>
    `px-3 py-1.5 rounded-full text-sm ${on ? 'bg-ice/15 text-ice' : 'text-slate-400 hover:text-foreground'}`;
  return (
    <nav className="mx-auto w-full max-w-[96rem] px-4 lg:px-8 pt-4 flex flex-wrap items-center justify-between gap-2">
      <Link href="/" aria-label="Beluga home" className="py-1">
        <Wordmark className="h-10" />
      </Link>
      <div className="flex flex-wrap items-center gap-1">
        <Link href="/" className={cls(active === 'live')}>
          Live container
        </Link>
        <Link href="/shipment" className={cls(active === 'shipment')}>
          Shipment<span className="hidden sm:inline"> & payment</span>
        </Link>
        <Link href="/insurer" className={cls(active === 'insurer')}>
          Insurer
        </Link>
        {me?.role === 'operator' && (
          <Link href="/operator" className={cls(active === 'operator')}>
            Operator
          </Link>
        )}
        {me && (
          <span className="ml-2 flex flex-wrap items-center gap-2 text-xs text-slate-400 [&>*]:whitespace-nowrap">
            <ProofToggle />
            <span title={me.org} className="rounded bg-panel px-2 py-1">
              Signed in: {ROLE_NAME[me.role]}
            </span>
            <SignOutButton />
          </span>
        )}
      </div>
    </nav>
  );
}
