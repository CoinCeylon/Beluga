// Early-warning rules on the live data. They run on every update and say what
// needs attention now, ideally before the cargo crosses the limit. Plain rules
// rather than a trained model: there is no real voyage data to train on yet, and
// a judge or insurer can read exactly why an alert fired.
import type { NodeId } from './reading.ts';

export type AlertLevel = 'info' | 'warn' | 'critical';

export interface Alert {
  /** Stable while the condition lasts, so the app can log each alert once. */
  key: string;
  level: AlertLevel;
  ts: string;
  node?: NodeId;
  title: string;
  detail: string;
}

export interface AlertInput {
  limitC: number;
  trusted: { ts: string; value: number | null; outliers?: string | null }[];
  readings: {
    node: string;
    seq: number;
    ts: string;
    t_air: number;
    door: number | boolean;
    tilt: number | null;
  }[];
}

export const ALERT_RULES = {
  /** Window for the warming trend, in voyage hours. */
  trendHours: 6,
  /** Warming faster than this (°C per hour) while still below the limit raises an alert. */
  warmingCPerHour: 0.25,
  /** Door open this long (minutes) is "left open". */
  doorMinutes: 30,
  /** A node tilted past this many degrees was moved or knocked. */
  tiltDeg: 30,
  /** Tilt events stay listed this long (voyage hours). */
  tiltHours: 12,
  /** A node whose offset from the others changes by this much (°C) is drifting. */
  driftC: 0.8,
  /** Readings missed before a node counts as silent. */
  silentReadings: 3,
};

const H = 3600000;
const fmtH = (h: number) =>
  h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${h < 10 ? h.toFixed(1) : Math.round(h)} h`;
const fmtDur = (min: number) =>
  min < 1
    ? 'under a minute'
    : min < 90
      ? `${Math.round(min)} min`
      : `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;
// Shown to people, so in the team's zone (same default as the web app).
const TZ =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.NEXT_PUBLIC_BELUGA_TZ || 'Asia/Colombo';
const hhmm = (ts: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(ts))
    .replace(',', '');

function slopePerHour(pts: { ts: string; value: number }[]): number {
  const t0 = Date.parse(pts[0].ts);
  const xs = pts.map((p) => (Date.parse(p.ts) - t0) / H);
  const ys = pts.map((p) => p.value);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0,
    den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return den ? num / den : 0;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function detectAlerts(
  { limitC, trusted, readings }: AlertInput,
  rules = ALERT_RULES
): Alert[] {
  const out: Alert[] = [];
  const pts = trusted.filter(
    (p): p is { ts: string; value: number; outliers?: string | null } => p.value !== null
  );
  const last = pts.at(-1);
  if (!last) return out;
  const now = Date.parse(last.ts);

  // 1. Above the limit right now.
  if (last.value > limitC) {
    let start = last.ts;
    for (let i = pts.length - 1; i >= 0 && pts[i].value > limitC; i--) start = pts[i].ts;
    const min = (now - Date.parse(start)) / 60000;
    out.push({
      key: `above:${start}`,
      level: 'critical',
      ts: start,
      title: min < 1 ? `Above ${limitC} °C` : `Above ${limitC} °C for ${fmtDur(min)}`,
      detail: `Trusted temperature is ${last.value.toFixed(1)} °C. Every minute adds to the degree-minutes that set the payout.`,
    });
  }

  // Door state from node A (the door-end node carries the switch).
  const aReadings = readings.filter((r) => r.node === 'A');
  const doorNow = !!aReadings.at(-1)?.door;
  let doorSince: string | null = null;
  if (doorNow)
    for (let i = aReadings.length - 1; i >= 0 && aReadings[i].door; i--)
      doorSince = aReadings[i].ts;
  const doorInWindow = aReadings.some(
    (r) => r.door && now - Date.parse(r.ts) <= rules.trendHours * H
  );

  // 2. Warming trend while still below the limit: the early warning.
  const win = pts.filter((p) => now - Date.parse(p.ts) <= rules.trendHours * H);
  if (win.length >= 4 && last.value <= limitC && !doorInWindow) {
    const slope = slopePerHour(win);
    if (slope >= rules.warmingCPerHour) {
      const hours = (limitC - last.value) / slope;
      out.push({
        key: 'warming',
        level: hours < 3 ? 'critical' : 'warn',
        ts: last.ts,
        title: `Warming ${slope.toFixed(2)} °C per hour`,
        detail: `At this rate the cargo passes ${limitC} °C in about ${fmtH(hours)}. Check the reefer unit and its power before it becomes an excursion.`,
      });
    }
  }

  // 3. Door left open.
  if (doorSince) {
    const min = (now - Date.parse(doorSince)) / 60000;
    out.push({
      key: `door:${doorSince}`,
      level: min >= rules.doorMinutes ? 'warn' : 'info',
      ts: doorSince,
      node: 'A',
      title: min >= rules.doorMinutes ? `Door open for ${fmtDur(min)}` : 'Door open',
      detail:
        min >= rules.doorMinutes
          ? 'Warm air is getting in. Close the door or record why it is open.'
          : 'Normal at a handover; an alert follows if it stays open.',
    });
  }

  const nodes = [...new Set(readings.map((r) => r.node))].sort() as NodeId[];
  const maxSeq = Math.max(...readings.map((r) => r.seq));
  for (const n of nodes) {
    const mine = readings.filter((r) => r.node === n);
    // 4. Moved or knocked.
    const tilted = mine
      .filter((r) => (r.tilt ?? 0) > rules.tiltDeg && now - Date.parse(r.ts) <= rules.tiltHours * H)
      .at(-1);
    if (tilted) {
      out.push({
        key: `tilt:${n}`,
        level: 'warn',
        ts: tilted.ts,
        node: n,
        title: `Sensor ${n} tilted ${Math.round(tilted.tilt!)}°`,
        detail: `At ${hhmm(tilted.ts)}${TZ === 'Asia/Colombo' ? ' SL time' : ''} the sensor was moved or knocked. Check its tamper seal; if its readings now differ, the other two outvote it.`,
      });
    }
    // 5. Silent.
    const lastSeq = mine.at(-1)?.seq ?? 0;
    if (maxSeq - lastSeq >= rules.silentReadings) {
      out.push({
        key: `silent:${n}:${lastSeq}`,
        level: 'warn',
        ts: mine.at(-1)!.ts,
        node: n,
        title: `Sensor ${n} silent`,
        detail: `No reading for ${maxSeq - lastSeq} intervals. The other two sensors still give a trusted value.`,
      });
    }
  }

  // 6. Outvoted now.
  const outl = (last.outliers ?? '').split('').filter(Boolean);
  for (const n of outl) {
    out.push({
      key: `outvoted:${n}`,
      level: 'warn',
      ts: last.ts,
      node: n as NodeId,
      title: `Sensor ${n} outvoted`,
      detail: `It disagrees with the other two by more than 1.5 °C, so its readings don't count. Tampering, a moved sensor or a failing probe.`,
    });
  }

  // 7. Drift: still agreeing, but its offset from the others is changing.
  const bySeq = new Map<number, Map<string, number>>();
  for (const r of readings) {
    if (!bySeq.has(r.seq)) bySeq.set(r.seq, new Map());
    bySeq.get(r.seq)!.set(r.node, r.t_air);
  }
  const seqs = [...bySeq.keys()].sort((a, b) => a - b).filter((s) => bySeq.get(s)!.size === 3);
  // Skip while any node is or was recently outvoted: its jump would look like drift in the other two.
  const recentOutliers = trusted.slice(-30).some((p) => (p.outliers ?? '') !== '');
  if (seqs.length >= 18 && !recentOutliers) {
    for (const n of nodes) {
      if (outl.includes(n)) continue;
      const off = (s: number) => {
        const m = bySeq.get(s)!;
        const others = [...m].filter(([k]) => k !== n).map(([, v]) => v);
        return m.get(n)! - median(others);
      };
      const recent = median(seqs.slice(-6).map(off));
      const base = median(seqs.slice(-30, -6).map(off));
      const d = recent - base;
      if (Math.abs(d) >= rules.driftC) {
        out.push({
          key: `drift:${n}`,
          level: 'info',
          ts: last.ts,
          node: n,
          title: `Node ${n} drifting ${d > 0 ? '+' : ''}${d.toFixed(1)} °C`,
          detail:
            'It still agrees with the others, but its offset is changing. Check the probe before it gets outvoted.',
        });
      }
    }
  }

  const rank = { critical: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
