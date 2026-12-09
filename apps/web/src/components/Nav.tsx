import Link from "next/link";

export function Nav({ active }: { active: "live" | "shipment" | "insurer" }) {
  const cls = (on: boolean) => `px-3 py-1.5 rounded-full text-sm ${on ? "bg-ice/15 text-ice" : "text-slate-400 hover:text-foreground"}`;
  return (
    <nav className="mx-auto w-full max-w-7xl px-4 pt-4 flex items-center justify-between">
      <Link href="/" className="font-semibold tracking-tight">🐋 Beluga</Link>
      <div className="flex gap-1">
        <Link href="/" className={cls(active === "live")}>Live container</Link>
        <Link href="/shipment" className={cls(active === "shipment")}>Shipment<span className="hidden sm:inline"> & payment</span></Link>
        <Link href="/insurer" className={cls(active === "insurer")}>Insurer</Link>
      </div>
    </nav>
  );
}
