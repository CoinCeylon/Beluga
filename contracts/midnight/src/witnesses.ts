// TypeScript side of the private inputs. Shape follows Midnight's
// WitnessContext convention: each witness returns [privateState, value].
// Types come from the compiled contract (src/managed/beluga/contract).

export interface BelugaPrivateState {
  readings: bigint[]; // 12 encoded temperatures, enc = round((t + 60) * 10)
  salt: Uint8Array; // 32 random bytes, kept by the prover to open the commitment later
}

export const encodeTemp = (c: number) => BigInt(Math.round((c + 60) * 10));

export const witnesses = {
  batchReadings: ({ privateState }: { privateState: BelugaPrivateState }): [BelugaPrivateState, bigint[]] => [privateState, privateState.readings],
  batchSalt: ({ privateState }: { privateState: BelugaPrivateState }): [BelugaPrivateState, Uint8Array] => [privateState, privateState.salt],
};
