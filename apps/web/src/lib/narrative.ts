import type { claimFile } from './claims';
import type { ProofStatus } from './midnight';

type ClaimFile = ReturnType<typeof claimFile>;
const fmt = (ts: string) =>
  `${ts.slice(8, 10)} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(ts.slice(5, 7)) - 1]} ${ts.slice(11, 16)} UTC`;
const hours = (min: number) =>
  min < 90 ? `${Math.round(min)} minutes` : `${+(min / 60).toFixed(1)} hours`;

/** The claim file as plain sentences, for an adjuster who will not read tables first. */
export function claimNarrative(
  f: ClaimFile,
  proofs: ProofStatus | null,
  product: string | null
): string[] {
  const out: string[] = [];
  const cargo = product ?? 'The cargo';
  const done = f.custody.filter((c) => c.confirmed);
  const disputed = f.custody.filter((c) => c.dispute);

  if (f.excursions.length === 0) {
    out.push(
      `${cargo} stayed at or below the agreed limit of ${f.limitC} °C for the whole record. Three independent sensor nodes signed every reading, and at least two agreed on each trusted value.`
    );
  } else {
    const total = f.excursions.reduce((s, e) => s + e.minutes, 0);
    const worst = [...f.excursions].sort((a, b) => b.degreeMinutes - a.degreeMinutes)[0];
    out.push(
      `${cargo} went above the agreed limit of ${f.limitC} °C ${f.excursions.length === 1 ? 'once' : `${f.excursions.length} times`}, for ${hours(total)} in total. ${f.excursions.length === 1 ? 'It' : 'The worst episode'} began ${fmt(worst.start)}, peaked at ${worst.peakC.toFixed(1)} °C and lasted ${hours(worst.minutes)}${worst.lat != null ? `, near ${worst.lat.toFixed(2)}, ${worst.lon!.toFixed(2)}` : ''}.`
    );
    const who = [...new Set(f.excursions.map((e) => e.custodian))];
    out.push(
      `${done.length ? 'According to the fingerprint-confirmed handovers' : 'No handover is confirmed yet, so by the planned route'}, ${who.length === 1 ? `${who[0]} had custody during ${f.excursions.length === 1 ? 'it' : 'all of them'}` : `custody during these episodes was with ${who.join(' and ')}`}.`
    );
  }
  out.push(
    `Thermal abuse adds up to ${Math.round(f.risk.degreeMinutes).toLocaleString()} degree-minutes above the limit, which puts the cargo in the "${f.risk.band}" quality band ${f.escrow ? 'under the terms both parties signed' : 'under the default frozen-seafood bands (no agreement yet)'}.`
  );

  if (done.length || disputed.length) {
    out.push(
      `${done.length} of ${f.custody.length} handovers were confirmed by both parties with a phone fingerprint and anchored on Cardano${disputed.length ? `; ${disputed.map((c) => `"${c.label}" was disputed by ${c.dispute!.by} ("${c.dispute!.reason}")`).join('; ')}` : ''}.`
    );
  }
  const seal = f.custody.find((c) => c.seal)?.seal;
  if (seal)
    out.push(
      `The container was sealed at packing with seal ${seal}; the seal number is inside the handover report hashed on Cardano.`
    );

  if (f.nodeIncidents.length) {
    out.push(
      `The sensors recorded ${f.nodeIncidents.length} incident${f.nodeIncidents.length > 1 ? 's' : ''} (listed below), such as a node disagreeing with the other two or a door opening. A node that disagrees is outvoted, so one faulty or tampered sensor cannot change the trusted temperature.`
    );
  }
  if (proofs) {
    out.push(
      `On Midnight, ${proofs.proven} of ${proofs.total} batches of 12 readings are proven at or below the limit without revealing the readings${proofs.refused ? `; ${proofs.refused} batch${proofs.refused > 1 ? 'es' : ''} could not be proven because a reading was above the limit` : ''}${proofs.network.startsWith('local') ? ' (local dry run, not yet on chain)' : ''}.`
    );
  }
  if (f.escrow?.settle) {
    out.push(
      `The escrow settled automatically: ${f.escrow.settle.pct}% (${f.escrow.settle.seller_ada} tADA) went to the seller and ${f.escrow.settle.buyer_ada} tADA back to the buyer, on a voyage summary signed by sensor nodes ${String(f.escrow.settle.nodes).split('').join(', ')}.`
    );
  } else if (f.escrow) {
    out.push(`${f.escrow.amountAda} tADA is locked in the Cardano escrow and has not settled yet.`);
  }
  const failed = f.evidence.checks.filter((c) => !c.ok);
  out.push(
    failed.length === 0
      ? `All ${f.evidence.checks.length} independent evidence checks pass (${f.evidence.checks.map((c) => c.name.toLowerCase()).join(', ')}).`
      : `${failed.length} of ${f.evidence.checks.length} evidence checks fail (${failed.map((c) => c.name).join(', ')}). Treat the affected readings with care; details are below.`
  );
  return out;
}
