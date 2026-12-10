// Waits for tNIGHT from the faucet, registers it for DUST generation, and waits for DUST (which pays fees).
import { unshieldedToken } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { DustAddress, MidnightBech32m } from '@midnightntwrk/wallet-sdk';
import * as Rx from 'rxjs';
import { NETWORK_ID } from './config.ts';
import { openWallet } from './wallet.ts';

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const { wallet, unshieldedKeystore } = await openWallet();
log('wallet started:', String(unshieldedKeystore.getBech32Address()));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const night = await Rx.firstValueFrom(
  wallet.state().pipe(
    Rx.throttleTime(10_000),
    Rx.tap((s: any) =>
      log(
        'syncing… synced =',
        s.isSynced,
        'tNIGHT =',
        String(s.unshielded.balances[unshieldedToken().raw] ?? 0n)
      )
    ),
    Rx.map((s: any) => s.unshielded.balances[unshieldedToken().raw] ?? 0n),
    Rx.filter((b: bigint) => b > 0n)
  )
);
log('tNIGHT balance:', String(night));

const state: any = await wallet.waitForSyncedState();
log('synced');
const unregistered = state.unshielded.availableCoins.filter(
  (c: any) => c.meta?.registeredForDustGeneration !== true
);
if (unregistered.length) {
  const target = String(DustAddress.encodePublicKey(NETWORK_ID, state.dust.publicKey));
  const dustReceiver = MidnightBech32m.parse(target).decode(DustAddress, NETWORK_ID);
  const { fee } = await wallet.estimateRegistration(unregistered);
  log('waiting for enough generated DUST to pay the registration fee', String(fee));
  await wallet.waitForGeneratedDust(unregistered, fee);
  const recipe = await wallet.registerNightUtxosForDustGeneration(
    unregistered,
    unshieldedKeystore.getPublicKey(),
    async (payload: any) => unshieldedKeystore.signData(payload),
    dustReceiver
  );
  const finalized = await wallet.finalizeRecipe(recipe);
  log('registration tx:', String(await wallet.submitTransaction(finalized)));
} else log('all NIGHT already registered for DUST');

await Rx.firstValueFrom(
  wallet.state().pipe(
    Rx.throttleTime(5_000),
    Rx.filter((s: any) => s.isSynced),
    Rx.filter((s: any) => s.dust.balance(new Date()) > 0n)
  )
);
log(
  'DUST balance:',
  String(((await Rx.firstValueFrom(wallet.state())) as any).dust.balance(new Date()))
);
await wallet.stop();
process.exit(0);
