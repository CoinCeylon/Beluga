import { MeshWallet } from '@meshsdk/core';
import { Address } from '@meshsdk/core-cst';

/**
 * A throwaway wallet that answers like a CIP-30 browser extension (hex address, signData, signTx
 * returning only the witness set). Used by tests to stand in for Lace or Eternl. Never holds funds.
 */
export async function fakeCip30() {
  const w = new MeshWallet({
    networkId: 0,
    key: { type: 'mnemonic', words: MeshWallet.brew() as string[] },
  });
  await w.init();
  const bech32 = await w.getChangeAddress();
  return {
    bech32,
    getChangeAddress: async () => Address.fromBech32(bech32).toBytes() as string,
    signData: (_addr: string, payload: string) => w.signData(payload, bech32, false),
    signTx: (tx: string, partial = true) => w.signTx(tx, partial, false),
  };
}
