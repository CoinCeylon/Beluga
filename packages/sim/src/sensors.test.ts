import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseHwNodes, readTemp } from './sensors.ts';

test('parses HW_NODES', () => {
  assert.deepEqual(parseHwNodes('A:ds18b20, B:28-abc ,C:file:/tmp/x'), {
    A: { kind: 'ds18b20' },
    B: { kind: 'ds18b20', id: '28-abc' },
    C: { kind: 'file', path: '/tmp/x' },
  });
  assert.deepEqual(parseHwNodes(''), {});
  assert.throws(() => parseHwNodes('D:ds18b20'));
});

test('reads a file source', () => {
  const d = mkdtempSync(join(tmpdir(), 'beluga-'));
  writeFileSync(join(d, 't'), '-18.4\n');
  assert.equal(readTemp({ kind: 'file', path: join(d, 't') }), -18.4);
  assert.equal(readTemp({ kind: 'file', path: join(d, 'missing') }), undefined);
});

test('reads a DS18B20 w1_slave and rejects a bad CRC', async () => {
  const d = mkdtempSync(join(tmpdir(), 'w1-'));
  mkdirSync(join(d, '28-0001'));
  writeFileSync(
    join(d, '28-0001', 'w1_slave'),
    '72 01 4b 46 7f ff 0e 10 57 : crc=57 YES\n72 01 4b 46 7f ff 0e 10 57 t=-18125\n'
  );
  process.env.W1_DIR = d;
  const { readTemp: read } = await import('./sensors.ts?w1=' + Date.now());
  assert.equal(read({ kind: 'ds18b20' }), -18.125);
  writeFileSync(join(d, '28-0001', 'w1_slave'), '72 01 : crc=00 NO\n72 01 t=-18125\n');
  assert.equal(read({ kind: 'ds18b20', id: '28-0001' }), undefined);
});
