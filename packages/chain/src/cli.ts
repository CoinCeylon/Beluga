// Small CLI to try the escrow on Preprod without the app.
//   pnpm --filter @beluga/chain cli wallets      create demo wallets (data/wallets.json) and show addresses + balances
//   pnpm --filter @beluga/chain cli fund         buyer sends 100 tADA each to seller and forwarder (they pay their own fees)
//   pnpm --filter @beluga/chain cli reclaim      lock 10 tADA with reclaim_after = now + 3 min, wait, then the buyer takes it back
//   pnpm --filter @beluga/chain cli demo         lock 20 tADA, sign a summary with 2 test node keys, settle
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { publicKeyHex, signHex, summaryMessage, blake2b256Hex, type VoyageSummary } from "@beluga/core";
import { EXPLORER, ROLES, SCRIPT_ADDRESS, lock, newMnemonic, reclaim, send, settle, waitForTx, wallet, type Role, type Terms } from "./escrow.ts";

const DATA = process.env.BELUGA_DATA ?? join(process.cwd(), "data");
mkdirSync(DATA, { recursive: true });
const file = join(DATA, "wallets.json");

function words(): Record<Role, string[]> {
  if (process.env.BUYER_MNEMONIC) {
    return { buyer: process.env.BUYER_MNEMONIC!.split(" "), seller: process.env.SELLER_MNEMONIC!.split(" "), forwarder: process.env.FORWARDER_MNEMONIC!.split(" ") };
  }
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(Object.fromEntries(ROLES.map((r) => [r, newMnemonic()])), null, 2));
  return JSON.parse(readFileSync(file, "utf8"));
}

const cmd = process.argv[2] ?? "wallets";
const ws = words();
const info = Object.fromEntries(await Promise.all(ROLES.map(async (r) => [r, await wallet(ws[r])]))) as Record<Role, Awaited<ReturnType<typeof wallet>>>;

if (cmd === "wallets") {
  console.log("Escrow script address:", SCRIPT_ADDRESS);
  for (const r of ROLES) {
    const bal = await info[r].w.getLovelace().catch(() => "0");
    console.log(`${r.padEnd(9)} ${info[r].address}  pkh ${info[r].pkh}  ${(Number(bal) / 1e6).toFixed(2)} tADA`);
  }
}

if (cmd === "demo") {
  const nodeSks = ["11", "22", "33"].map((x) => x.repeat(32)); // test node keys
  const terms: Terms = {
    buyer: info.buyer.pkh, seller: info.seller.pkh, forwarder: info.forwarder.pkh,
    nodeKeys: nodeSks.map(publicKeyHex), container: "MSKU1234567",
    bands: [{ maxDegreeMinutes: 30, sellerPct: 100 }, { maxDegreeMinutes: 180, sellerPct: 95 }, { maxDegreeMinutes: 600, sellerPct: 70 }],
    deadline: Date.now() + 30 * 86400000, reclaimAfter: Date.now() + 60 * 86400000,
  };
  const locked = await lock(ws.buyer, terms, 20_000_000);
  console.log("lock:", EXPLORER + locked.txHash);
  const summary: VoyageSummary = { container: "MSKU1234567", readingsRoot: blake2b256Hex(new TextEncoder().encode("cli-demo")), degreeMinutes: 120, maxTempCenti: -1650, count: 1008 };
  const msg = summaryMessage(summary);
  const sigs = [0, 2].map((k) => ({ keyIndex: k, signature: signHex(msg, nodeSks[k]) }));
  console.log("waiting for the lock to confirm…");
  for (let t = 0; t < 40; t++) {
    await new Promise((r) => setTimeout(r, 15000));
    try {
      const s = await settle({ signerWords: ws.buyer, signerRole: "buyer", terms, escrow: locked, summary, sigs, buyerAddress: info.buyer.address, sellerAddress: info.seller.address });
      console.log(`settle (${s.pct}% to seller):`, EXPLORER + s.txHash);
      break;
    } catch (e) {
      const m = (e as Error).message;
      if (!m.includes("not found")) { console.error(m); break; }
    }
  }
}

if (cmd === "fund") {
  const res = await send(ws.buyer, [info.seller.address, info.forwarder.address].map((address) => ({ address, lovelace: 100_000_000 })));
  console.log("fund:", EXPLORER + res.txHash);
}

if (cmd === "reclaim") {
  // Nobody settles (e.g. the nodes never sign): after reclaim_after the buyer gets the money back.
  const terms: Terms = {
    buyer: info.buyer.pkh, seller: info.seller.pkh, forwarder: info.forwarder.pkh,
    nodeKeys: ["11", "22", "33"].map((x) => publicKeyHex(x.repeat(32))), container: "MSKU7654321",
    bands: [{ maxDegreeMinutes: 30, sellerPct: 100 }, { maxDegreeMinutes: 180, sellerPct: 95 }, { maxDegreeMinutes: 600, sellerPct: 70 }],
    deadline: Date.now() + 60_000, reclaimAfter: Date.now() + 180_000,
  };
  const locked = await lock(ws.buyer, terms, 10_000_000);
  console.log("lock:", EXPLORER + locked.txHash);
  await waitForTx(locked.txHash);
  const wait = terms.reclaimAfter + 60_000 - Date.now(); // validity starts after reclaim_after; leave a slot margin
  console.log(`locked; waiting ${Math.ceil(wait / 1000)} s until reclaim_after has passed…`);
  await new Promise((r) => setTimeout(r, Math.max(0, wait)));
  for (let t = 0; t < 10; t++) {
    try {
      const r = await reclaim(ws.buyer, terms, locked);
      console.log("reclaim:", EXPLORER + r.txHash);
      break;
    } catch (e) {
      console.error("reclaim not accepted yet:", (e as Error).message.slice(0, 200));
      await new Promise((r) => setTimeout(r, 20000));
    }
  }
}
