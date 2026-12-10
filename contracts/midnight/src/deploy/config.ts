// Midnight Preview network (ledger 9). The proof server always runs locally (Docker, port 6300).
export const NETWORK_ID = 'preview';
export const CONFIG = {
  node: process.env.MIDNIGHT_NODE ?? 'https://rpc.preview.midnight.network',
  indexer:
    process.env.MIDNIGHT_INDEXER ?? 'https://indexer.preview.midnight.network/api/v4/graphql',
  indexerWS:
    process.env.MIDNIGHT_INDEXER_WS ?? 'wss://indexer.preview.midnight.network/api/v4/graphql/ws',
  proofServer: process.env.MIDNIGHT_PROOF_SERVER ?? 'http://127.0.0.1:6300',
  faucet: 'https://midnight-tmnight-preview.nethermind.dev/',
};
