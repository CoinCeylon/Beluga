import { Nav } from '@/components/Nav';
import { Operator } from '@/components/Operator';
import { requireAccountPage } from '@/lib/auth';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Beluga · operator' };
export const dynamic = 'force-dynamic';

export default async function Page() {
  const me = await requireAccountPage('/operator');
  if (me.role !== 'operator') redirect('/');
  return (
    <>
      <Nav active="operator" />
      <Operator myId={me.id} />
    </>
  );
}
