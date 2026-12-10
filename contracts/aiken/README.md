# Beluga escrow (Aiken, Plutus V3)

Pay-on-proof escrow for one reefer container. See `validators/escrow.ak`.

- **Settle**: at least 2 of the 3 in-container nodes signed the voyage summary (ed25519, checked
  on-chain), and the buyer signs, or the seller signs after the deadline. The locked ADA is split by
  the agreed refund band.
- **Reclaim**: the buyer takes the funds back after `reclaim_after` if nobody settled.
- **Cancel**: buyer, seller and forwarder all sign.

The nodes sign the CBOR of `Summary`. `packages/core/src/plutus.ts` produces the same bytes
off-chain, and the test `message_matches_off_chain_encoder` pins that.

```bash
aiken check   # 15 tests
aiken build   # writes plutus.json
```
