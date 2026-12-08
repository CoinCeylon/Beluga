use aiken/crypto.{VerificationKeyHash}

/// One payout band: if the voyage's degree-minutes above the limit are at or
/// below `max_degree_minutes`, the seller gets `seller_pct` percent.
pub type Band {
  max_degree_minutes: Int,
  seller_pct: Int,
}

/// Terms the buyer, seller and forwarder agreed before the container was sealed.
pub type EscrowDatum {
  buyer: VerificationKeyHash,
  seller: VerificationKeyHash,
  forwarder: VerificationKeyHash,
  /// ed25519 public keys (32 bytes) of the three in-container nodes.
  node_keys: List<ByteArray>,
  /// Container number, as UTF-8 bytes, e.g. "MSKU1234567".
  container: ByteArray,
  /// Bands sorted by max_degree_minutes ascending. Anything above the last band pays 0%.
  bands: List<Band>,
  /// POSIX ms. After this the seller may settle without the buyer.
  deadline: Int,
  /// POSIX ms. After this, with no settlement, the buyer may reclaim.
  reclaim_after: Int,
}

/// What the nodes sign at the end of the voyage.
pub type Summary {
  container: ByteArray,
  /// blake2b-256 commitment to every trusted reading hash, in order.
  readings_root: ByteArray,
  degree_minutes: Int,
  max_temp_centi: Int,
  count: Int,
}

pub type NodeSig {
  key_index: Int,
  signature: ByteArray,
}

pub type Action {
  Settle { summary: Summary, sigs: List<NodeSig> }
  Reclaim
  Cancel
}
