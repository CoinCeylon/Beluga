use aiken/cbor
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash, verify_ed25519_signature}
use beluga/types.{Band, NodeSig, Summary}
use cardano/address.{VerificationKey}
use cardano/assets
use cardano/transaction.{Output}

/// Bytes the nodes sign: the CBOR of the summary.
pub fn summary_message(summary: Summary) -> ByteArray {
  cbor.serialise(summary)
}

/// Number of distinct node keys with a valid signature over the summary.
pub fn valid_node_sigs(
  keys: List<ByteArray>,
  summary: Summary,
  sigs: List<NodeSig>,
) -> Int {
  let msg = summary_message(summary)
  sigs
    |> list.filter_map(
        fn(s) {
          when list.at(keys, s.key_index) is {
            Some(key) ->
              if verify_ed25519_signature(key, msg, s.signature) {
                Some(s.key_index)
              } else {
                None
              }
            None -> None
          }
        },
      )
    |> list.unique
    |> list.length
}

/// Seller's percentage for a given number of degree-minutes.
pub fn seller_pct(bands: List<Band>, degree_minutes: Int) -> Int {
  when list.find(bands, fn(b) { degree_minutes <= b.max_degree_minutes }) is {
    Some(b) -> b.seller_pct
    None -> 0
  }
}

/// Lovelace paid to a plain verification-key address with this hash.
pub fn paid_to(outputs: List<Output>, who: VerificationKeyHash) -> Int {
  list.foldl(
    outputs,
    0,
    fn(o, acc) {
      when o.address.payment_credential is {
        VerificationKey(h) ->
          if h == who {
            acc + assets.lovelace_of(o.value)
          } else {
            acc
          }
        _ -> acc
      }
    },
  )
}
