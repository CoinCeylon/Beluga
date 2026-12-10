// TypeScript side of the private inputs. Shape follows Midnight's
// WitnessContext convention: each witness returns [privateState, value].
// Types come from the compiled contract (src/managed/beluga/contract).

export interface BelugaPrivateState {
  readings: bigint[]; // 12 encoded temperatures, enc = round((t + 60) * 10)
  salt: Uint8Array; // 32 random bytes, kept by the prover to open the commitment later
}

export const encodeTemp = (c: number) => BigInt(Math.round((c + 60) * 10));

export const witnesses = {
  batchReadings: ({
    privateState,
  }: {
    privateState: BelugaPrivateState;
  }): [BelugaPrivateState, bigint[]] => [privateState, privateState.readings],
  batchSalt: ({
    privateState,
  }: {
    privateState: BelugaPrivateState;
  }): [BelugaPrivateState, Uint8Array] => [privateState, privateState.salt],
};

// Rounds up, so a reading of -17.96 °C encodes as -17.9 and is never let through as -18.0.
export const encodeTempUp = (c: number) => BigInt(Math.ceil(Math.round((c + 60) * 1000) / 100));
