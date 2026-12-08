use aiken/collection/list
use aiken/interval
use beluga/rules.{paid_to, seller_pct, summary_message, valid_node_sigs}
use beluga/types.{
  Action, Band, Cancel, EscrowDatum, NodeSig, Reclaim, Settle, Summary,
}
use cardano/address.{from_script, from_verification_key}
use cardano/assets.{from_lovelace}
use cardano/transaction.{
  Input, NoDatum, Output, OutputReference, Transaction, find_input, placeholder,
}

/// Pay-on-proof escrow for one reefer container.
///
/// Settle: at least 2 of the 3 in-container nodes signed the voyage summary,
/// and either the buyer signs, or the deadline has passed and the seller signs.
/// The locked ADA is split by the agreed band.
/// Reclaim: the buyer takes the funds back after `reclaim_after`.
/// Cancel: all three parties sign (before loading).
validator escrow {
  spend(
    datum: Option<EscrowDatum>,
    action: Action,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(d) = datum
    let signed = fn(k) { list.has(tx.extra_signatories, k) }
    when action is {
      Settle { summary, sigs } -> {
        expect Some(own) = find_input(tx.inputs, own_ref)
        let locked = assets.lovelace_of(own.output.value)
        let pct = seller_pct(d.bands, summary.degree_minutes)
        let seller_share = locked * pct / 100
        let buyer_share = locked - seller_share
        and {
          summary.container == d.container,
          valid_node_sigs(d.node_keys, summary, sigs) >= 2,
          or {
            signed(d.buyer),
            and {
              signed(d.seller),
              interval.is_entirely_after(tx.validity_range, d.deadline),
            },
          },
          paid_to(tx.outputs, d.seller) >= seller_share,
          paid_to(tx.outputs, d.buyer) >= buyer_share,
        }
      }
      Reclaim -> and {
          signed(d.buyer),
          interval.is_entirely_after(tx.validity_range, d.reclaim_after),
        }
      Cancel -> and {
          signed(d.buyer),
          signed(d.seller),
          signed(d.forwarder),
        }
    }
  }

  else(_) {
    fail
  }
}

// ---- Tests ----
// Node keys and signatures come from packages/core/scripts/aiken-vectors.ts
// (fixed test keys, never used for real nodes).

const readings_root =
  #"ed12e5be646834f46b3e5a24ce5b96b06ffaa2f8af6313cb6e4693af4655d08f"

const node_key_0 =
  #"d04ab232742bb4ab3a1368bd4615e4e6d0224ab71a016baf8520a332c9778737"

const node_key_1 =
  #"a09aa5f47a6759802ff955f8dc2d2a14a5c99d23be97f864127ff9383455a4f0"

const node_key_2 =
  #"17cb79fb2b4120f2b1ec65e4198d6e08b28e813feb01e4a400839b85e18080ce"

const sig_0 =
  #"935876271224067c8a9d66f85f9ca2f2b7508f87fbb7acad956adc13133ff11b1fc40490b5602ef841bc639b67367d5c0cf64e17956b4ef7244a01b33304d80e"

const sig_1 =
  #"86e3602f601cb352ce04daf3cfaa095975cb3867dda0ef665956d223742b1fc99fd5cc17bb42eeddfb08dfa5974ea5328f8708be1a882e2fce768ec59d255e0a"

const sig_2 =
  #"a91883d6b0df899bbf40f751dcfb4deb4396e049a3876303d672e31fa033d9c1c5796e2069f83f03d69b835dbe6cc200b1f18c346806a8d2c002c752a88b9e05"

const msg_cbor =
  #"d8799f4b4d534b55313233343536375820ed12e5be646834f46b3e5a24ce5b96b06ffaa2f8af6313cb6e4693af4655d08f18783906711903f0ff"

const buyer = #"b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0"

const seller = #"5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e"

const forwarder = #"f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0"

const script_hash = #"5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c5c"

const locked = 100_000_000

const deadline = 1_800_000_000_000

const reclaim_after = 1_900_000_000_000

fn datum() -> EscrowDatum {
  EscrowDatum {
    buyer,
    seller,
    forwarder,
    node_keys: [node_key_0, node_key_1, node_key_2],
    container: "MSKU1234567",
    bands: [
      Band { max_degree_minutes: 30, seller_pct: 100 },
      Band { max_degree_minutes: 180, seller_pct: 95 },
      Band { max_degree_minutes: 600, seller_pct: 70 },
    ],
    deadline,
    reclaim_after,
  }
}

fn summary() -> Summary {
  Summary {
    container: "MSKU1234567",
    readings_root,
    degree_minutes: 120,
    max_temp_centi: -1650,
    count: 1008,
  }
}

const own_ref = OutputReference { transaction_id: #"00", output_index: 0 }

fn pay(who: ByteArray, amount: Int) -> Output {
  Output {
    address: from_verification_key(who),
    value: from_lovelace(amount),
    datum: NoDatum,
    reference_script: None,
  }
}

fn tx(
  signers: List<ByteArray>,
  outputs: List<Output>,
  after: Int,
) -> Transaction {
  let own = Input {
    output_reference: own_ref,
    output: Output {
      address: from_script(script_hash),
      value: from_lovelace(locked),
      datum: NoDatum,
      reference_script: None,
    },
  }
  Transaction {
    ..placeholder,
    inputs: [own],
    outputs,
    extra_signatories: signers,
    validity_range: interval.after(after),
  }
}

// 120 degree-minutes falls in the 95% band.
fn fair_split() -> List<Output> {
  [pay(seller, 95_000_000), pay(buyer, 5_000_000)]
}

fn two_sigs() -> List<NodeSig> {
  [
    NodeSig { key_index: 0, signature: sig_0 },
    NodeSig { key_index: 2, signature: sig_2 },
  ]
}

test message_matches_off_chain_encoder() {
  summary_message(summary()) == msg_cbor
}

test settle_with_buyer_and_two_nodes() {
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs: two_sigs() },
    own_ref,
    tx([buyer], fair_split(), 0),
  )
}

test settle_with_all_three_nodes() {
  let sigs = [
    NodeSig { key_index: 0, signature: sig_0 },
    NodeSig { key_index: 1, signature: sig_1 },
    NodeSig { key_index: 2, signature: sig_2 },
  ]
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs },
    own_ref,
    tx([buyer], fair_split(), 0),
  )
}

test settle_fails_with_one_node() fail {
  escrow.spend(
    Some(datum()),
    Settle {
      summary: summary(),
      sigs: [NodeSig { key_index: 0, signature: sig_0 }],
    },
    own_ref,
    tx([buyer], fair_split(), 0),
  )
}

test settle_fails_with_same_node_twice() fail {
  let sigs = [
    NodeSig { key_index: 0, signature: sig_0 },
    NodeSig { key_index: 0, signature: sig_0 },
  ]
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs },
    own_ref,
    tx([buyer], fair_split(), 0),
  )
}

test settle_fails_when_summary_altered() fail {
  // Someone lowers the degree-minutes to get a better band: signatures no longer match.
  let forged = Summary { ..summary(), degree_minutes: 10 }
  escrow.spend(
    Some(datum()),
    Settle { summary: forged, sigs: two_sigs() },
    own_ref,
    tx([buyer], [pay(seller, locked)], 0),
  )
}

test settle_fails_with_signature_under_wrong_key() fail {
  let sigs = [
    NodeSig { key_index: 0, signature: sig_1 },
    NodeSig { key_index: 2, signature: sig_2 },
  ]
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs },
    own_ref,
    tx([buyer], fair_split(), 0),
  )
}

test settle_fails_when_seller_underpaid() fail {
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs: two_sigs() },
    own_ref,
    tx([buyer], [pay(seller, 70_000_000), pay(buyer, 30_000_000)], 0),
  )
}

test settle_fails_when_buyer_refund_missing() fail {
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs: two_sigs() },
    own_ref,
    tx([buyer], [pay(seller, 95_000_000)], 0),
  )
}

test seller_settles_alone_after_deadline() {
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs: two_sigs() },
    own_ref,
    tx([seller], fair_split(), deadline + 1),
  )
}

test seller_cannot_settle_alone_before_deadline() fail {
  escrow.spend(
    Some(datum()),
    Settle { summary: summary(), sigs: two_sigs() },
    own_ref,
    tx([seller], fair_split(), 0),
  )
}

test buyer_reclaims_after_window() {
  escrow.spend(
    Some(datum()),
    Reclaim,
    own_ref,
    tx([buyer], [], reclaim_after + 1),
  )
}

test buyer_cannot_reclaim_early() fail {
  escrow.spend(Some(datum()), Reclaim, own_ref, tx([buyer], [], deadline + 1))
}

test cancel_needs_all_three() {
  escrow.spend(
    Some(datum()),
    Cancel,
    own_ref,
    tx([buyer, seller, forwarder], [], 0),
  )
}

test cancel_fails_without_forwarder() fail {
  escrow.spend(Some(datum()), Cancel, own_ref, tx([buyer, seller], [], 0))
}
