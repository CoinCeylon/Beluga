import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// End-to-end: a fresh app + simulator on port 3100 with throwaway data, Cardano switched off.
const PORT = 3100;
const data = process.env.E2E_DATA ?? mkdtempSync(join(tmpdir(), 'beluga-e2e-'));
process.env.E2E_DATA = data;
process.env.BELUGA_REEFER_KEY = 'e2e-reefer-key'; // the app accepts it; the simulator plays the reefer's telematics feed

export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts', // starts the simulator once the app is up
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  webServer: [
    {
      command: `pnpm --filter @beluga/web exec next dev -p ${PORT}`,
      url: `http://localhost:${PORT}/api/sim/control`,
      env: {
        BELUGA_DATA: join(data, 'web'),
        BELUGA_CHAIN_OFF: '1',
        BELUGA_OPERATOR_CODE: 'OPER-ATOR1',
        BELUGA_REEFER_KEY: 'e2e-reefer-key',
      },
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
