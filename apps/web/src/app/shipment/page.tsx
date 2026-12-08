import { Nav } from "@/components/Nav";
import { Shipment } from "@/components/Shipment";

export default function Page() {
  return (<><Nav active="shipment" /><Shipment container="MSKU1234567" /></>);
}
