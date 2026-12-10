import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { join } from 'node:path';

// The simulated nodes, pointed at the test app. Playwright starts the app (webServer) before this runs.
export default async function globalSetup() {
  const data = process.env.E2E_DATA!;
  const sim = spawn('pnpm', ['--filter', '@beluga/sim', 'start'], {
    env: {
      ...process.env,
      INGEST_URL: 'http://localhost:3100/api/ingest',
      SIM_DATA: join(data, 'sim'),
      TICK_MS: '250',
    },
    // Keep the simulator's log next to the test data, for when a test fails.
    stdio: ['ignore', openSync(join(data, 'sim.log'), 'a'), openSync(join(data, 'sim.log'), 'a')],
    detached: true,
  });
  return () => {
    try {
      process.kill(-sim.pid!);
    } catch {
      /* already gone */
    }
  };
}
