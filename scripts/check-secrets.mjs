#!/usr/bin/env node
// Fails if a tracked file looks like it holds a wallet secret.
// The hackathon rules forbid secrets in the public repo, and the demo wallets
// (mnemonics, Midnight seed) live only in the git-ignored .env.
// Usage: pnpm check:secrets
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

const forbiddenFiles = [
  {
    re: /(^|\/)\.env(\..+)?$/,
    why: 'env file (only .env.example may be committed)',
    allow: /\.env\.example$/,
  },
  { re: /(^|\/)demo-wallets\.env$/, why: 'demo wallet file' },
  { re: /midnight-keys\.tgz$/, why: 'Midnight key archive' },
  { re: /\.(pem|key|skey)$/, why: 'key file' },
];

const patterns = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, why: 'PEM private key' },
  { re: /\b(addr_xsk|ed25519e?_sk|xprv)1[0-9a-z]{20,}/, why: 'bech32 signing key' },
  // NAME=value or "name": "value" where the name says secret and the value is a literal
  {
    re: /\b[A-Z_]*(MNEMONIC|SEED|PRIVATE_KEY|SECRET)[A-Z_]*\s*[=:]\s*["']?([0-9a-f]{32,}|([a-z]{3,8} ){11,23}[a-z]{3,8})\b/i,
    why: 'secret assigned a literal value',
  },
  // A bare 12 to 24 word phrase on one line, inside quotes
  { re: /["'`](([a-z]{3,8} ){11,23}[a-z]{3,8})["'`]/, why: 'possible mnemonic phrase' },
];

const skip =
  /(^|\/)(pnpm-lock\.yaml|LICENSE)$|\.(png|jpg|jpeg|gif|ico|woff2?|wasm|zkir|prover|verifier)$/;
const problems = [];

for (const f of files) {
  for (const { re, why, allow } of forbiddenFiles) {
    if (re.test(f) && !(allow && allow.test(f))) problems.push(`${f}: ${why}`);
  }
  if (skip.test(f)) continue;
  let text;
  try {
    text = readFileSync(f, 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\0')) continue; // binary
  text.split('\n').forEach((line, i) => {
    for (const { re, why } of patterns) {
      if (re.test(line)) problems.push(`${f}:${i + 1}: ${why}`);
    }
  });
}

if (problems.length) {
  console.error('Possible secrets in tracked files:\n' + problems.map((p) => '  ' + p).join('\n'));
  console.error('\nMove them to .env (git-ignored). If a line is a false positive, reword it.');
  process.exit(1);
}
console.log(`No secrets found in ${files.length} tracked files.`);
