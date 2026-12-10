import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectAlerts, type AlertInput } from './alerts.ts';

const T0 = Date.parse('2026-12-05T00:00:00Z');
const at = (min: number) => new Date(T0 + min * 60000).toISOString();

/** 30-minute steps; temps(i) gives the trusted value, nodes share it plus a fixed offset. */
function voyage(
  n: number,
  temp: (i: number) => number,
  extra: (i: number, node: string) => Partial<AlertInput['readings'][number]> = () => ({})
): AlertInput {
  const trusted = [],
    readings = [];
  for (let i = 0; i < n; i++) {
    trusted.push({ ts: at(i * 30), value: temp(i), outliers: '' });
    for (const [node, off] of [
      ['A', -0.3],
      ['B', 0],
      ['C', 0.6],
    ] as const) {
      readings.push({
        node,
        seq: i + 1,
        ts: at(i * 30),
        t_air: temp(i) + off,
        door: 0,
        tilt: 1.5,
        ...extra(i, node),
      });
    }
  }
  return { limitC: -18, trusted, readings };
}

test('steady voyage raises nothing', () => {
  assert.deepEqual(detectAlerts(voyage(40, () => -22)), []);
});

test('slow warming warns before the limit, with time to breach', () => {
  const a = detectAlerts(voyage(40, (i) => (i < 30 ? -22 : -22 + (i - 30) * 0.2))); // 0.4 °C/h
  const w = a.find((x) => x.key === 'warming');
  assert.ok(w, 'warming alert');
  assert.equal(w!.level, 'warn');
  assert.match(w!.detail, /about \d/);
});

test('above the limit is critical and says for how long', () => {
  const a = detectAlerts(voyage(20, (i) => (i < 16 ? -22 : -15)));
  assert.equal(a[0].level, 'critical');
  assert.match(a[0].title, /Above -18 °C for 1 h 30 min/);
});

test('door left open warns after 30 minutes', () => {
  const a = detectAlerts(
    voyage(
      20,
      () => -21,
      (i, n) => ({ door: n === 'A' && i >= 17 ? 1 : 0 })
    )
  );
  const d = a.find((x) => x.key.startsWith('door:'));
  assert.equal(d?.level, 'warn');
  assert.match(d!.title, /Door open for 60 min/);
});

test('a tilted node is reported as moved', () => {
  const a = detectAlerts(
    voyage(
      20,
      () => -22,
      (i, n) => ({ tilt: n === 'C' && i === 15 ? 38 : 1.5 })
    )
  );
  assert.ok(a.some((x) => x.node === 'C' && /tilted 38/.test(x.title)));
});

test('a node that stops reporting is silent', () => {
  const v = voyage(20, () => -22);
  v.readings = v.readings.filter((r) => !(r.node === 'B' && r.seq > 15));
  assert.ok(detectAlerts(v).some((x) => x.key.startsWith('silent:B')));
});

test('a drifting node is flagged before it is outvoted', () => {
  const a = detectAlerts(
    voyage(
      40,
      () => -22,
      (i, n) => (n === 'B' && i >= 34 ? { t_air: -22 + 1.1 } : {})
    )
  );
  assert.ok(a.some((x) => x.key === 'drift:B'));
});

test('an outvoted node does not make the honest two look like they drift', () => {
  const v = voyage(
    40,
    () => -22,
    (i, n) => (n === 'C' && i >= 34 ? { t_air: -26 } : {})
  );
  v.trusted = v.trusted.map((p, i) => (i >= 34 ? { ...p, outliers: 'C' } : p));
  const a = detectAlerts(v);
  assert.ok(!a.some((x) => x.key.startsWith('drift:')));
  assert.ok(a.some((x) => x.key === 'outvoted:C'));
});
