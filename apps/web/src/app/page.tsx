import { Dashboard } from '@/components/Dashboard';
import { Nav } from '@/components/Nav';
import { requireAccountPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const me = await requireAccountPage('/');
  return (
    <>
      <Nav active="live" />
      <Dashboard container="MSKU1234567" operator={me.role === 'operator'} />
    </>
  );
}
