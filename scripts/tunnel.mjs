// pnpm tunnel: expose http://localhost:3000 over HTTPS (needed for passkeys on a phone).
// Uses cloudflared(.exe) from the repo root if it is there (Windows without winget), otherwise from PATH.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const local = [join(root, 'cloudflared.exe'), join(root, 'cloudflared')].find((p) => existsSync(p));
const bin = local ?? 'cloudflared';
const port = process.env.PORT ?? '3000';

console.log(
  `Starting a Cloudflare quick tunnel to http://localhost:${port} using ${local ? local : 'cloudflared from PATH'}…`
);
console.log('Open the https://….trycloudflare.com address it prints on your phone.\n');
const child = spawn(bin, ['tunnel', '--url', `http://localhost:${port}`], { stdio: 'inherit' });
child.on('error', (e) => {
  console.error(`Could not start cloudflared (${e.message}).`);
  console.error(
    'Put cloudflared.exe in the repo root, or install it: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/'
  );
  process.exit(1);
});
child.on('exit', (code) => process.exit(code ?? 0));
