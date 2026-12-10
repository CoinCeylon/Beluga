import { Nav } from '@/components/Nav';
import { Shipment } from '@/components/Shipment';
import { requireAccountPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const me = await requireAccountPage('/shipment');
  return (
    <>
      <Nav active="shipment" />
      <Shipment container="MSKU1234567" role={me.role} org={me.org} />
    </>
  );
}
