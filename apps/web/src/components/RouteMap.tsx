'use client';
import type { Snapshot } from '@/lib/types';
import { ROUTE } from '@beluga/core';
import { geoMercator, geoPath } from 'd3-geo';
import { useMemo } from 'react';
import { feature } from 'topojson-client';
import land from 'world-atlas/land-110m.json';

// Offline map: coastlines ship with the app, so the demo works without internet.
const W = 760,
  H = 380;

function tempColor(v: number | null, limit: number) {
  if (v === null) return '#64748b';
  if (v > limit) return '#f87171';
  if (v > limit - 2) return '#fbbf24';
  return '#38bdf8';
}

export function RouteMap({ snap }: { snap: Snapshot }) {
  const { path, proj, landD } = useMemo(() => {
    const geo = feature(
      land as never,
      (land as never as { objects: { land: never } }).objects.land
    ) as never;
    const proj = geoMercator().fitExtent(
      [
        [10, 10],
        [W - 10, H - 10],
      ],
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'MultiPoint',
          coordinates: [
            [-12, 56],
            [84, 2],
          ],
        },
      } as never
    );
    const path = geoPath(proj);
    return { path, proj, landD: path(geo) ?? '' };
  }, []);

  const routeD =
    path({ type: 'LineString', coordinates: ROUTE.map((p) => [p.lon, p.lat]) } as never) ?? '';
  const valueBySeq = new Map(snap.trusted.map((t) => [t.seq, t.value]));
  const track = snap.readings.filter((r) => r.node === 'A' && r.lat != null && r.lon != null);
  const pos = snap.position ? proj([snap.position.lon, snap.position.lat]) : null;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto rounded-lg bg-[#071223]"
      role="img"
      aria-label="Voyage route"
    >
      <path d={landD} fill="#13243b" stroke="#1f3655" strokeWidth={0.6} />
      <path
        d={routeD}
        fill="none"
        stroke="#7dd3fc"
        strokeOpacity={0.35}
        strokeDasharray="4 5"
        strokeWidth={1.4}
      />
      {track.map((r, i) => {
        const p = proj([r.lon!, r.lat!]);
        return p ? (
          <circle
            key={i}
            cx={p[0]}
            cy={p[1]}
            r={2}
            fill={tempColor(valueBySeq.get(r.seq) ?? null, snap.limitC)}
          />
        ) : null;
      })}
      {ROUTE.filter((p) => p.port).map((p) => {
        const xy = proj([p.lon, p.lat])!;
        return (
          <g key={p.name}>
            <circle cx={xy[0]} cy={xy[1]} r={3.5} fill="#e6f1ff" />
            <text x={xy[0] + 6} y={xy[1] - 6} fontSize={11} fill="#cbd5e1">
              {p.name}
            </text>
          </g>
        );
      })}
      {pos && (
        <g>
          <circle cx={pos[0]} cy={pos[1]} r={9} fill="#7dd3fc" opacity={0.25}>
            <animate attributeName="r" values="6;14;6" dur="2s" repeatCount="indefinite" />
          </circle>
          <circle
            cx={pos[0]}
            cy={pos[1]}
            r={4.5}
            fill="#7dd3fc"
            stroke="#050b14"
            strokeWidth={1.5}
          />
        </g>
      )}
      <g fontSize={10} fill="#94a3b8">
        <circle cx={16} cy={H - 34} r={3} fill="#38bdf8" />
        <text x={24} y={H - 31}>
          cold
        </text>
        <circle cx={64} cy={H - 34} r={3} fill="#fbbf24" />
        <text x={72} y={H - 31}>
          near limit
        </text>
        <circle cx={136} cy={H - 34} r={3} fill="#f87171" />
        <text x={144} y={H - 31}>
          over limit
        </text>
        <text x={16} y={H - 14}>
          Positions at sea are approximate; production uses the reefer modem&apos;s GPS.
        </text>
      </g>
    </svg>
  );
}
