// Prints the Preview address to paste into the tNIGHT faucet.
import { CONFIG } from './config.ts';
import { keys } from './wallet.ts';
console.log(`Send tNIGHT to: ${keys().unshieldedKeystore.getBech32Address()}`);
console.log(`Faucet: ${CONFIG.faucet}`);
