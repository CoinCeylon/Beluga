import type { Role as ChainRole } from '@beluga/chain';
import 'server-only';

// Demo wallets for each party, from .env (Preprod testnet only). In production
// each party signs with their own wallet; the passkey gate stays the same.
export function mnemonic(role: ChainRole): string[] | null {
  const v = process.env[`${role.toUpperCase()}_MNEMONIC`];
  return v ? v.trim().split(/\s+/) : null;
}

// BELUGA_CHAIN_OFF=1 forces the offline flow (end-to-end tests, rehearsals without tADA).
export const chainEnabled = () =>
  process.env.BELUGA_CHAIN_OFF !== '1' &&
  !!(mnemonic('buyer') && mnemonic('seller') && mnemonic('forwarder'));

type Info = { address: string; pkh: string };
const g = globalThis as unknown as { __walletInfo?: Partial<Record<ChainRole, Info>> };

export async function walletInfo(role: ChainRole): Promise<Info | null> {
  const words = mnemonic(role);
  if (!words) return null;
  g.__walletInfo ??= {};
  if (!g.__walletInfo[role]) {
    const { wallet } = await import('@beluga/chain');
    const { address, pkh } = await wallet(words);
    g.__walletInfo[role] = { address, pkh };
  }
  return g.__walletInfo[role]!;
}

export async function chain() {
  return import('@beluga/chain');
}
