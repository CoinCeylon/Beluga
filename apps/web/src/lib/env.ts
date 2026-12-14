import { log } from './log';

/**
 * Checks the configuration once at start-up and says plainly what is missing or risky, instead of failing later
 * in the middle of a demo. Never prints a secret's value, only whether it is set.
 */
export function checkEnv() {
  const e = process.env;
  const set = (k: string) => !!e[k]?.trim();
  const words = (k: string) => (e[k] ?? '').trim().split(/\s+/).filter(Boolean).length;
  const problems: string[] = [];
  const wallets = ['BUYER_MNEMONIC', 'SELLER_MNEMONIC', 'FORWARDER_MNEMONIC'];
  const given = wallets.filter(set);
  if (given.length && given.length < 3)
    problems.push(`Only ${given.join(', ')} set: all three demo wallets are needed for Cardano`);
  for (const k of given)
    if (![15, 24].includes(words(k))) problems.push(`${k} should have 15 or 24 words`);
  if (set('BELUGA_OPERATOR_TOKEN') && (e.BELUGA_OPERATOR_TOKEN ?? '').length < 24)
    problems.push('BELUGA_OPERATOR_TOKEN is short: use a long random value');
  if (e.NODE_ENV === 'production' && set('BELUGA_OPERATOR_CODE'))
    problems.push('BELUGA_OPERATOR_CODE is a rehearsal code: leave it unset for real use');
  for (const p of problems) log.warn('configuration', { problem: p });
  log.info('beluga starting', {
    cardano:
      e.BELUGA_CHAIN_OFF === '1'
        ? 'off (BELUGA_CHAIN_OFF=1)'
        : given.length === 3
          ? 'preprod'
          : 'off (no demo wallets)',
    demoMode: e.BELUGA_DEMO_MODE === '1' ? 'on (one-click sign-in, no fingerprint)' : 'off',
    reeferIntegration: set('BELUGA_REEFER_KEY') ? 'on' : 'off',
    operatorToken: set('BELUGA_OPERATOR_TOKEN') ? 'set' : 'not set',
    logLevel: e.LOG_LEVEL ?? 'info',
  });
}
