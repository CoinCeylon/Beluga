// Verify a Beluga evidence pack without trusting the Beluga server.
//   pnpm verify-evidence beluga-evidence-MSKU1234567.json            offline checks (signatures, chains, summary, reports)
//   pnpm verify-evidence beluga-evidence-MSKU1234567.json --online   also checks the Cardano Preprod transactions via Koios
import { verifyEvidence, type Check, type EvidencePack } from '@beluga/core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const file = process.argv[2];
if (!file) {
  console.error('usage: pnpm verify-evidence <evidence.json> [--online]');
  process.exit(2);
}
const pack = JSON.parse(
  readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8')
) as EvidencePack;
if (pack.format !== 'beluga-evidence/1')
  throw new Error(`not a Beluga evidence pack: ${pack.format}`);

const { checks } = verifyEvidence(pack);

if (process.argv.includes('--online')) {
  const KOIOS = 'https://preprod.koios.rest/api/v1';
  const txs = [
    ...pack.handovers
      .filter((h) => h.anchorTx && h.anchorTx !== 'offline')
      .map((h) => ({
        kind: `handover ${h.stage}`,
        tx: h.anchorTx!,
        expect: { report_hash: h.reportHash },
      })),
    ...(pack.agreement?.lockTx && pack.agreement.lockTx !== 'offline'
      ? [{ kind: 'escrow lock', tx: pack.agreement.lockTx, expect: { container: pack.container } }]
      : []),
    ...(pack.agreement?.settleTx && pack.agreement.settleTx !== 'offline' && pack.summary
      ? [
          {
            kind: 'escrow settle',
            tx: pack.agreement.settleTx,
            expect: { readings_root: pack.summary.summary.readingsRoot },
          },
        ]
      : []),
  ];
  if (txs.length) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (process.env.KOIOS_TOKEN) headers.authorization = `Bearer ${process.env.KOIOS_TOKEN}`;
    const res = await fetch(`${KOIOS}/tx_metadata`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ _tx_hashes: txs.map((t) => t.tx) }),
    });
    const rows = (await res.json()) as {
      tx_hash: string;
      metadata: Record<string, Record<string, unknown>> | null;
    }[];
    for (const t of txs) {
      const meta = rows.find((r) => r.tx_hash === t.tx)?.metadata?.['1967'];
      const ok = !!meta && Object.entries(t.expect).every(([k, v]) => meta[k] === v);
      checks.push({
        name: `On Cardano: ${t.kind}`,
        ok,
        detail: meta
          ? `tx ${t.tx.slice(0, 12)}… metadata ${ok ? 'matches' : 'differs: ' + JSON.stringify(meta)}`
          : `tx ${t.tx.slice(0, 12)}… not found on Preprod`,
      });
    }
  }
}

const pad = Math.max(...checks.map((c: Check) => c.name.length));
console.log(`Beluga evidence pack for ${pack.container} (generated ${pack.generatedAt})\n`);
for (const c of checks)
  console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name.padEnd(pad)}  ${c.detail}`);
const ok = checks.every((c) => c.ok);
console.log(`\n${ok ? 'Everything checks out.' : 'Some checks FAILED: do not rely on this pack.'}`);
process.exit(ok ? 0 : 1);
