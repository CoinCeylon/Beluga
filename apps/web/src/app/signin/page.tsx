import { SignIn } from '@/components/SignIn';
import { demoMode, ensureOperatorInvite, hasOperator } from '@/lib/auth';

export const metadata = { title: 'Beluga · sign in' };
export const dynamic = 'force-dynamic';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams;
  ensureOperatorInvite();
  return (
    <SignIn
      next={q.next ?? null}
      code={q.code ?? ''}
      firstRun={!hasOperator() && !demoMode()}
      demo={demoMode()}
    />
  );
}
