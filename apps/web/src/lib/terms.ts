import {
  FROZEN_SEAFOOD,
  isWitnessLevel,
  riskConfigFromBands,
  type PayoutBand,
  type RiskConfig,
  type WitnessLevel,
} from '@beluga/core';
import 'server-only';
import { db } from './db';
import { CLAIM_WINDOWS, INCOTERMS, type Incoterm } from './settlement';

/** Risk bands for a container: the agreed payout bands once terms exist, the demo defaults before. */
export function riskConfig(container: string): RiskConfig {
  const a = db.prepare('SELECT terms FROM agreements WHERE container=?').get(container) as
    { terms: string } | undefined;
  if (!a) return FROZEN_SEAFOOD;
  const t = JSON.parse(a.terms) as { bands: PayoutBand[]; limitC: number };
  return riskConfigFromBands(t.bands, t.limitC);
}

export function agreedProduct(container: string): { product: string; route: string } | null {
  const a = db.prepare('SELECT terms FROM agreements WHERE container=?').get(container) as
    { terms: string } | undefined;
  return a ? (({ product, route }) => ({ product, route }))(JSON.parse(a.terms)) : null;
}

export interface TermsInput {
  amountAda: number;
  product: string;
  quantityT: number;
  bands: PayoutBand[];
  deadlineDays: number;
  /** Where the risk passes from seller to buyer (lib/settlement.ts). */
  incoterm: Incoterm;
  /** How long the buyer has after delivery to inspect and raise a quality claim. */
  claimWindowMin: number;
  /** Which record decides the payout: 0 manual, 1 USB logger, 2 reefer telematics, 3 Beluga sensors. */
  witnessLevel: WitnessLevel;
}

/** Checks what the seller typed in the agreement wizard; throws a plain message on the first problem. */
export function validateTerms(t: Partial<TermsInput>): TermsInput {
  const amountAda = Number(t.amountAda);
  if (!(amountAda >= 2 && amountAda <= 200))
    throw new Error('Amount must be between 2 and 200 tADA (testnet demo wallets)');
  const product = String(t.product ?? '')
    .trim()
    .slice(0, 60);
  if (!product) throw new Error('Name the product');
  const quantityT = Number(t.quantityT);
  if (!(quantityT > 0 && quantityT <= 30))
    throw new Error('Quantity must be between 0 and 30 t (one 40 ft reefer)');
  const bands = (t.bands ?? []).map((b) => ({
    maxDegreeMinutes: Math.round(Number(b.maxDegreeMinutes)),
    sellerPct: Math.round(Number(b.sellerPct)),
  }));
  if (bands.length !== 3) throw new Error('Give three payout bands');
  for (let i = 0; i < 3; i++) {
    const b = bands[i];
    if (!(b.maxDegreeMinutes >= 0 && b.maxDegreeMinutes <= 100000))
      throw new Error(`Band ${i + 1}: degree-minutes must be 0 to 100,000`);
    if (!(b.sellerPct >= 0 && b.sellerPct <= 100))
      throw new Error(`Band ${i + 1}: seller share must be 0 to 100%`);
    if (i > 0 && b.maxDegreeMinutes <= bands[i - 1].maxDegreeMinutes)
      throw new Error('Each band must allow more degree-minutes than the one before');
    if (i > 0 && b.sellerPct > bands[i - 1].sellerPct)
      throw new Error("The seller's share can't grow as the cargo gets warmer");
  }
  const deadlineDays = Math.round(Number(t.deadlineDays));
  if (!(deadlineDays >= 22 && deadlineDays <= 90))
    throw new Error('Deadline must be 22 to 90 days (the voyage takes 21)');
  const incoterm = String(t.incoterm ?? 'CIF').toUpperCase() as Incoterm;
  if (!(incoterm in INCOTERMS)) throw new Error('Pick an Incoterm: FOB, CFR, CIF or DAP');
  const claimWindowMin = Math.round(Number(t.claimWindowMin ?? 2880));
  if (!(CLAIM_WINDOWS as readonly number[]).includes(claimWindowMin))
    throw new Error('Pick an inspection window from the list');
  const witnessLevel = Number(t.witnessLevel ?? 3);
  if (!isWitnessLevel(witnessLevel))
    throw new Error('Pick which record decides the payout (level 0 to 3)');
  return {
    amountAda,
    product,
    quantityT,
    bands,
    deadlineDays,
    incoterm,
    claimWindowMin,
    witnessLevel,
  };
}
