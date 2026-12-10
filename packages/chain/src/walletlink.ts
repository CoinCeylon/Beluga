import { deserializeAddress } from '@meshsdk/core';
import { Address, checkSignature, generateNonce } from '@meshsdk/core-cst';

/** A one-time message for the wallet to sign (CIP-30 signData takes hex). */
export const linkNonce = (accountId: string) =>
  generateNonce(`Use this wallet for Beluga account ${accountId}: `);

/** A one-time message for signing in, or for confirming one step, with a wallet instead of a fingerprint. */
export const signInNonce = (purpose: 'sign in' | 'confirm a step') =>
  generateNonce(`Beluga: ${purpose} with this wallet: `);

/** CIP-30 wallets return addresses as hex bytes; people paste bech32. Accept both. */
export function toBech32(address: string) {
  return /^[0-9a-f]+$/i.test(address)
    ? Address.fromBytes(address as never).toBech32()
    : Address.fromBech32(address).toBech32();
}

/**
 * Check that the wallet holding `address` signed `nonce` (CIP-8 / CIP-30 signData).
 * Returns the bech32 address and its payment key hash, or throws with a plain reason.
 */
export async function verifyWalletLink(
  nonce: string,
  address: string,
  sig: { signature: string; key: string }
) {
  const bech32 = toBech32(address);
  if (!bech32.startsWith('addr_test1'))
    throw new Error('Switch your wallet to the Preprod test network first');
  const pkh = deserializeAddress(bech32).pubKeyHash;
  if (!pkh) throw new Error('That is a script address. Use a normal wallet address');
  if (!(await checkSignature(nonce, sig, bech32)))
    throw new Error("The wallet's signature did not match this address");
  return { address: bech32, pkh };
}
