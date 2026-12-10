import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proofBatches } from './batches.ts';

const rows = (temps: number[]) =>
  temps.flatMap((t, i) =>
    (['A', 'B', 'C'] as const).map((node) => ({
      node,
      seq: i + 1,
      ts: `2026-12-05T00:${String(i).padStart(2, '0')}:00Z`,
      t_air_c: node === 'C' ? t + 0.3 : t,
    }))
  );

test('trusted series splits into 12-reading batches, last one padded with its warmest value', () => {
  const temps = Array.from({ length: 30 }, (_, i) => -22 + (i % 5) * 0.1);
  const { batches, skipped } = proofBatches(rows(temps), -18);
  assert.equal(skipped, 0);
  assert.equal(batches.length, 3);
  assert.deepEqual(
    batches.map((b) => [b.fromSeq, b.toSeq, b.real]),
    [
      [1, 12, 12],
      [13, 24, 12],
      [25, 30, 6],
    ]
  );
  assert.ok(batches.every((b) => b.values.length === 12 && b.provable));
  assert.equal(batches[2].values[11], batches[2].maxC);
});

test('a batch with a warm reading is not provable; points without quorum are skipped', () => {
  const temps = Array.from({ length: 24 }, () => -22);
  temps[15] = -15;
  const r = rows(temps);
  // seq 3: all three nodes disagree, so no trusted value
  for (const x of r) if (x.seq === 3) x.t_air_c = { A: -22, B: -10, C: 2 }[x.node];
  const { batches, skipped } = proofBatches(r, -18);
  assert.equal(skipped, 1);
  assert.deepEqual(
    batches.map((b) => b.provable),
    [true, false]
  );
  assert.equal(batches[1].maxC, -15);
});
