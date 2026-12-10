// Client-side shape of /api/containers/[id]. Kept in sync with lib/queries.ts.
export interface Snapshot {
  container: string;
  limitC: number;
  agreed: { product: string; route: string } | null;
  nodes: { node: string; pubkey: string }[];
  perNode: {
    node: string;
    seq: number;
    ts: string;
    t_air: number;
    t_probe: number;
    case_c: number;
    sig_ok: number;
    chain_ok: number;
    attested: number;
    hash: string;
  }[];
  trusted: {
    seq: number;
    ts: string;
    value: number | null;
    status: 'trusted' | 'provisional' | 'disagreement';
    agreeing: string;
    outliers: string;
  }[];
  readings: {
    node: string;
    seq: number;
    ts: string;
    t_air: number;
    t_probe: number;
    door: number;
    tilt: number | null;
    lat: number | null;
    lon: number | null;
    sig_ok: number;
    chain_ok: number;
  }[];
  risk: {
    degreeMinutes: number;
    minutesAbove: number;
    maxC: number | null;
    band: 'Good' | 'Watch' | 'At risk' | 'Reject';
    payoutPct: number;
  };
  shelf: { usedPct: number; daysLeftAtMinus18: number; extraLossDays: number };
  position: { lat: number; lon: number; ts: string } | null;
  totals: {
    readings: number;
    sigOk: number;
    chainOk: number;
    attestations: number;
    attestOk: number;
  };
  alerts: {
    key: string;
    level: 'info' | 'warn' | 'critical';
    ts: string;
    node?: string;
    title: string;
    detail: string;
  }[];
  satellite: null | {
    last: {
      t: string;
      n: number;
      lo: number;
      hi: number;
      avg: number;
      door: number;
      tilt: number;
      seq: number;
      nodes: string;
      bytes: number;
    };
    count: number;
    totalBytes: number;
  };
  events: { id: number; ts: string; kind: string; node: string | null; detail: string }[];
  reefer: {
    source: string;
    ts: string;
    supply_c: number | null;
    return_c: number | null;
    setpoint_c: number | null;
    alarms: string[];
  }[];
}

export interface SimControl {
  scenario: 'normal' | 'door_open' | 'compressor_weak' | 'compressor_fail';
  fault: 'none' | 'tamper' | 'dead';
  offline: boolean;
  paused: boolean;
  speed: number;
  failAtDay?: number | null; // failure-voyage preset: the compressor dies on this voyage day
}
