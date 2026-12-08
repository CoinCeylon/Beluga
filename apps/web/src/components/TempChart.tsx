"use client";
import type { Snapshot } from "@/lib/types";

const COLORS: Record<string, string> = { A: "#38bdf8", B: "#a78bfa", C: "#f472b6" };

export function TempChart({ snap }: { snap: Snapshot }) {
  const W = 760, H = 260, P = { l: 44, r: 12, t: 12, b: 26 };
  const pts = snap.trusted;
  if (pts.length < 2) return <div className="h-[260px] grid place-items-center text-sm text-slate-400">Waiting for readings…</div>;
  const s0 = pts[0].seq, s1 = pts.at(-1)!.seq;
  const vals = snap.readings.map((r) => r.t_air).concat([snap.limitC]);
  const lo = Math.floor(Math.min(...vals) - 1), hi = Math.ceil(Math.max(...vals) + 1);
  const x = (seq: number) => P.l + ((seq - s0) / Math.max(1, s1 - s0)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const path = (xs: { seq: number; v: number | null }[]) =>
    xs.reduce((d, p, i) => (p.v === null ? d : d + `${d && xs[i - 1]?.v !== null ? "L" : "M"}${x(p.seq).toFixed(1)},${y(p.v).toFixed(1)}`), "");
  const byNode = (n: string) => snap.readings.filter((r) => r.node === n).map((r) => ({ seq: r.seq, v: r.t_air }));
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const bad = pts.filter((p) => p.status !== "trusted" || (p.value !== null && p.value > snap.limitC));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Container temperature over time">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#1c2f4a" />
          <text x={P.l - 6} y={y(t) + 4} textAnchor="end" className="num" fontSize="10" fill="#7b8ba3">{t.toFixed(0)}°</text>
        </g>
      ))}
      {bad.map((p) => (
        <rect key={p.seq} x={x(p.seq) - 2} y={P.t} width={4} height={H - P.t - P.b} fill={p.status === "disagreement" ? "#f472b622" : "#f8717122"} />
      ))}
      <line x1={P.l} x2={W - P.r} y1={y(snap.limitC)} y2={y(snap.limitC)} stroke="#f87171" strokeDasharray="5 4" />
      <text x={W - P.r} y={y(snap.limitC) - 5} textAnchor="end" fontSize="10" fill="#f87171">limit {snap.limitC} °C</text>
      {["A", "B", "C"].map((n) => (
        <path key={n} d={path(byNode(n))} fill="none" stroke={COLORS[n]} strokeOpacity={0.45} strokeWidth={1.2} />
      ))}
      <path d={path(pts.map((p) => ({ seq: p.seq, v: p.value })))} fill="none" stroke="#e6f1ff" strokeWidth={2.2} />
      <text x={P.l} y={H - 6} fontSize="10" fill="#7b8ba3" className="num">{pts[0].ts.slice(0, 16).replace("T", " ")}</text>
      <text x={W - P.r} y={H - 6} fontSize="10" fill="#7b8ba3" textAnchor="end" className="num">{pts.at(-1)!.ts.slice(0, 16).replace("T", " ")} UTC</text>
    </svg>
  );
}

export const NODE_COLORS = COLORS;
