import { expect, test, type Browser, type Page } from '@playwright/test';

const C = 'MSKU1234567';
const OPERATOR_CODE = 'OPER-ATOR1'; // matches BELUGA_OPERATOR_CODE in playwright.config.ts
const ERROR_TOAST = '[data-sonner-toast][data-type="error"]'; // errors show as toasts

async function passkeys(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

/** A fresh browser with its own authenticator, enrolled with an invite code (or signed in if it already has a passkey). */
async function enrol(browser: Browser, code: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await passkeys(page);
  await page.goto(`/signin?code=${code}`);
  await page.getByRole('button', { name: 'Set up with fingerprint, face or PIN' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'));
  return page;
}

type Party = 'Seller' | 'Freight forwarder' | 'Buyer';
/** The operator plus one browser per company, each signed in to its own account. */
async function parties(browser: Browser) {
  const op = await enrol(browser, OPERATOR_CODE);
  const invite = async (role: string) =>
    (await (await op.request.post('/api/operator', { data: { action: 'invite', role } })).json())
      .code as string;
  const pages: Record<Party, Page> = {
    Seller: await enrol(browser, await invite('seller')),
    'Freight forwarder': await enrol(browser, await invite('forwarder')),
    Buyer: await enrol(browser, await invite('buyer')),
  };
  return { op, pages, invite };
}

const control = (page: Page, body: object) =>
  page.request.post('/api/sim/control', { data: { container: C, ...body } });
const snapshot = async (page: Page) => (await page.request.get(`/api/containers/${C}`)).json();

/** Acts on the current party's page: `role(...)` switches browser, `act` clicks and waits for the fingerprint round trip. */
function actor(pages: Record<Party, Page>) {
  let page = pages.Seller;
  const role = async (name: Party) => {
    page = pages[name];
    await page.goto('/shipment');
  };
  const act = async (name: string | RegExp, scope?: (p: Page) => ReturnType<Page['locator']>) => {
    await (scope ? scope(page) : page.locator('main'))
      .getByRole('button', { name })
      .first()
      .click();
    await expect(page.locator('main button:disabled')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator(ERROR_TOAST)).toHaveCount(0);
  };
  return { role, act, page: () => page };
}

test('live dashboard shows three verified nodes', async ({ browser }) => {
  const op = await enrol(browser, OPERATOR_CODE);
  await control(op, { speed: 240 });
  await op.goto('/');
  await expect(op.getByText('Sensors in the container')).toBeVisible();
  await expect(op.getByText('Demo control')).toBeVisible();
  await expect.poll(async () => (await snapshot(op)).perNode.length, { timeout: 30_000 }).toBe(3);
  await expect
    .poll(async () => {
      const s = await snapshot(op);
      return s.totals.readings > 0 && s.totals.sigOk === s.totals.readings;
    })
    .toBe(true);
});

test('each company only gets its own steps; strangers get nothing', async ({
  browser,
  request,
}) => {
  const { pages, invite } = await parties(browser);
  // Not signed in: pages send you to sign in, data and controls are refused.
  const anon = await (await browser.newContext()).newPage();
  await anon.goto('/shipment');
  await expect(anon).toHaveURL(/\/signin/);
  expect((await request.get(`/api/shipments/${C}`)).status()).toBe(401);
  expect((await request.get(`/api/containers/${C}`)).status()).toBe(401);
  expect(
    (await request.post('/api/sim/control', { data: { container: C, paused: true } })).status()
  ).toBe(401);
  expect(
    (
      await request.post(`/api/shipments/${C}`, { data: { action: 'lock', role: 'buyer' } })
    ).status()
  ).toBe(401);
  // A company can't run the site or act without its own fingerprint, whatever role it claims.
  const seller = pages.Seller;
  expect(
    (
      await seller.request.post('/api/operator', { data: { action: 'invite', role: 'buyer' } })
    ).status()
  ).toBe(403);
  expect(
    (
      await seller.request.post('/api/sim/control', { data: { container: C, paused: true } })
    ).status()
  ).toBe(403);
  const forged = await seller.request.post(`/api/shipments/${C}`, {
    data: { action: 'lock', role: 'buyer' },
  });
  expect(forged.status()).toBe(400);
  expect((await forged.json()).error).toMatch(/Fingerprint confirmation required/);
  await seller.goto('/');
  await expect(seller.getByText('Demo control')).toHaveCount(0);
  // An invite code works once.
  const code = await invite('insurer');
  await enrol(browser, code);
  const again = await (await browser.newContext()).newPage();
  await again.goto(`/signin?code=${code}`);
  await expect(again.locator(ERROR_TOAST)).toContainText('not valid');
});

test('full shipment: agree, lock, hand over, settle, verify evidence', async ({ browser }) => {
  const { op, pages } = await parties(browser);
  await op.request.post('/api/sim/reset', { data: { container: C } });
  await control(op, { speed: 240 });
  await expect.poll(async () => (await snapshot(op)).perNode.length, { timeout: 30_000 }).toBe(3);
  const { role, act, page } = actor(pages);
  const handover = (label: string) => act('Confirm', (p) => p.locator('li', { hasText: label }));

  await role('Seller');
  await act(/Propose terms/);
  await role('Freight forwarder');
  await act('Sign terms');
  await role('Buyer');
  await expect(page().getByRole('button', { name: /Propose terms/ })).toHaveCount(0);
  await act('Sign terms');
  await act(/Lock \d+ test ADA/);
  await expect(
    page()
      .getByText(/locked/i)
      .first()
  ).toBeVisible();

  await role('Seller');
  await expect(page().getByRole('button', { name: /Lock/ })).toHaveCount(0);
  await page().getByLabel('Container seal number').fill('MLCN4471203');
  await handover('Packed and sealed');
  await expect(page().getByText('MLCN4471203').first()).toBeVisible();
  await role('Freight forwarder');
  await handover('Packed and sealed');
  await handover('Loaded on vessel');

  // Delivery is refused while the ship is at sea.
  await page()
    .locator('li', { hasText: 'Delivered to buyer' })
    .getByRole('button', { name: 'Confirm' })
    .click();
  await expect(page().locator(ERROR_TOAST)).toContainText('still at sea');
  await page().locator(ERROR_TOAST).getByRole('button', { name: /close/i }).click();

  await expect
    .poll(async () => (await snapshot(op)).readings.at(-1)?.ts ?? '', {
      timeout: 120_000,
      intervals: [2000],
    })
    .toMatch(/^2026-12-2[2-9]/);
  await role('Freight forwarder');
  await handover('Delivered to buyer');
  await role('Buyer');
  await handover('Delivered to buyer');
  await act(/Close voyage/);
  await expect(page().getByRole('button', { name: 'Release payment' })).toBeVisible({
    timeout: 30_000,
  });
  // Settlement: the statement shows the money and the evidence; the buyer may raise a quality claim, then accepts.
  await expect(page().getByText(/Settlement statement/)).toBeVisible();
  await expect(page().getByText(/Paid to the seller/)).toBeVisible();
  await page().getByRole('button', { name: 'Raise a quality claim' }).click();
  const dlg = page().getByRole('dialog');
  await dlg.getByRole('textbox').fill('12 cartons soft at the core, survey SGS-RTM-0412');
  await dlg.getByRole('button', { name: 'Raise the claim' }).click();
  await expect(page().getByText(/Quality claim raised/)).toBeVisible({ timeout: 10_000 });
  await page()
    .getByRole('button', { name: /Accept and release payment/ })
    .click();
  await page().getByRole('dialog').getByRole('button', { name: 'Accept and release' }).click();
  await expect(page().getByText('to the seller').first()).toBeVisible({ timeout: 30_000 });

  // Re-checking the whole record reads every signed batch, so give a slow CI runner time.
  await page().getByRole('button', { name: 'Check it now' }).click();
  await expect(page().getByText('Reading signatures')).toBeVisible({ timeout: 30_000 });
  await expect(page().locator('main li .text-bad')).toHaveCount(0);

  await page().goto('/insurer');
  await expect(page().getByText('No excursion')).toBeVisible();

  await page()
    .getByRole('link', { name: /Claim report/ })
    .click();
  await expect(page().getByRole('heading', { name: 'What happened' })).toBeVisible();
  await expect(page().getByText(/escrow settled automatically/)).toBeVisible();
  await expect(
    page()
      .getByText(/seal MLCN4471203/)
      .first()
  ).toBeVisible();
});

test("level 2: the reefer's own telematics decides the payout, confirmed by the forwarder", async ({
  browser,
}) => {
  const { op, pages } = await parties(browser);
  await op.request.post('/api/sim/reset', { data: { container: C } });
  await control(op, { speed: 240 });
  await expect.poll(async () => (await snapshot(op)).perNode.length, { timeout: 30_000 }).toBe(3);
  const { role, act, page } = actor(pages);
  const handover = (label: string) => act('Confirm', (p) => p.locator('li', { hasText: label }));

  await role('Seller');
  await page()
    .getByLabel('Which record decides the payout')
    .selectOption({ label: "Level 2: the reefer unit's telematics" });
  await act(/Propose terms/);
  await expect(page().getByText(/The payout follows the reefer telematics record/)).toBeVisible();
  await role('Freight forwarder');
  await act('Sign terms');
  await role('Buyer');
  await act('Sign terms');
  await act(/Lock \d+ test ADA/);

  await role('Seller');
  await page().getByLabel('Container seal number').fill('MLCN4471203');
  await handover('Packed and sealed');
  await role('Freight forwarder');
  await handover('Packed and sealed');
  await handover('Loaded on vessel');
  await expect
    .poll(async () => (await snapshot(op)).readings.at(-1)?.ts ?? '', {
      timeout: 120_000,
      intervals: [2000],
    })
    .toMatch(/^2026-12-2[2-9]/);
  await handover('Delivered to buyer');
  await role('Buyer');
  await handover('Delivered to buyer');
  await act(/Close voyage and sum up the reefer telematics record/);
  // Only Beluga's bridge has signed: the payment can't be released yet, and the sensors are not asked.
  await expect(page().getByText(/bridge signed the summary/)).toBeVisible();
  await expect(page().getByRole('button', { name: 'Release payment' })).toHaveCount(0);
  await role('Freight forwarder');
  await act(/confirm the summary/);
  await role('Buyer');
  await expect(page().getByRole('button', { name: 'Release payment' })).toBeVisible({
    timeout: 30_000,
  });
  await page()
    .getByRole('button', { name: /Accept and release payment/ })
    .click();
  await page().getByRole('dialog').getByRole('button', { name: 'Accept and release' }).click();
  await expect(page().getByText('to the seller').first()).toBeVisible({ timeout: 30_000 });
  // Proof details are folded away by default; the signers are the bridge and the forwarder, not the sensors.
  await expect(page().getByText(/signed by bridge, forwarder/)).toBeAttached();

  // The evidence check recomputes the summary from the reefer feed and checks the agreed keys.
  await page().getByRole('button', { name: 'Check it now' }).click();
  await expect(page().getByText('Voyage summary matches the agreed record')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page().locator('main li .text-bad')).toHaveCount(0);
});

test('level 0: manual readings count only once another company countersigns them', async ({
  browser,
}) => {
  const { op, pages } = await parties(browser);
  await op.request.post('/api/sim/reset', { data: { container: C } });
  await control(op, { speed: 240 });
  await expect.poll(async () => (await snapshot(op)).perNode.length, { timeout: 30_000 }).toBe(3);
  const { role, act, page } = actor(pages);
  const handover = (label: string) => act('Confirm', (p) => p.locator('li', { hasText: label }));
  const addReading = async (t: string) => {
    await page().getByLabel('Display reads (°C)').fill(t);
    await act(/Add reading/);
  };

  await role('Seller');
  await page()
    .getByLabel('Which record decides the payout')
    .selectOption({ label: 'Level 0: manual readings' });
  await act(/Propose terms/);
  await role('Freight forwarder');
  await act('Sign terms');
  await addReading('-21.5');
  await addReading('-14');
  await addReading('-21');
  // The forwarder can't countersign its own reading.
  await expect(page().getByRole('button', { name: /Countersign/ })).toHaveCount(0);
  await role('Buyer');
  await act('Sign terms');
  await act(/Countersign/);
  await act(/Countersign/);
  await act(/Countersign/);
  await expect(page().getByText('✓ counts')).toHaveCount(3);
  await act(/Lock \d+ test ADA/);

  await role('Seller');
  await page().getByLabel('Container seal number').fill('MLCN4471203');
  await handover('Packed and sealed');
  await role('Freight forwarder');
  await handover('Packed and sealed');
  await handover('Loaded on vessel');
  await expect
    .poll(async () => (await snapshot(op)).readings.at(-1)?.ts ?? '', {
      timeout: 120_000,
      intervals: [2000],
    })
    .toMatch(/^2026-12-2[2-9]/);
  await handover('Delivered to buyer');
  await role('Buyer');
  await handover('Delivered to buyer');
  await act(/Close voyage and sum up the manual readings record/);
  await act(/confirm the summary/);
  // The -14 °C reading put the cargo over the limit, so the agreed record says it was too warm.
  await expect(page().getByText(/too warm for a while/)).toBeVisible();
  await page().getByRole('button', { name: 'Check it now' }).click();
  await expect(page().getByText('Voyage summary matches the agreed record')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page().locator('main li .text-bad')).toHaveCount(0);
});

test('a refused handover is marked disputed and custody moves on', async ({ browser }) => {
  const { op, pages } = await parties(browser);
  await op.request.post('/api/sim/reset', { data: { container: C } });
  await control(op, { speed: 60 });
  await expect.poll(async () => (await snapshot(op)).perNode.length, { timeout: 30_000 }).toBe(3);
  const { role, act, page } = actor(pages);
  const sealed = (p: Page) => p.locator('li', { hasText: 'Packed and sealed' });

  // Agreement wizard: the seller sets their own amount and bands.
  await role('Seller');
  await page().getByLabel('Payment locked by the buyer (test ADA)').fill('40');
  await page().getByLabel('Band 2 seller percent').fill('90');
  await act(/Propose terms \(40 test ADA\)/);
  await expect(page().getByText('90%', { exact: true })).toBeVisible();
  await role('Freight forwarder');
  await act('Sign terms');
  await role('Buyer');
  await act('Sign terms');
  await act(/Lock 40 test ADA/);
  await role('Seller');
  await page().getByLabel('Container seal number').fill('MLCN4471203');
  await act('Confirm', sealed);

  await role('Freight forwarder');
  await sealed(page()).getByRole('button', { name: 'Refuse' }).click();
  await sealed(page())
    .getByLabel('Reason for refusing')
    .fill('Seal number on the door does not match the papers');
  await act(/Refuse with fingerprint/, sealed);
  await expect(sealed(page()).getByText(/Disputed by the freight forwarder/)).toBeVisible();

  // The dispute closes the record, so the next handover can go ahead.
  await act('Confirm', (p) => p.locator('li', { hasText: 'Loaded on vessel' }));

  await page().goto('/insurer');
  await expect(page().getByText(/Disputed by Lanka Reefer Logistics/)).toBeVisible();
  await page().goto('/insurer/report');
  await expect(page().getByText(/was disputed by Lanka Reefer Logistics/)).toBeVisible();
});

type FakeWallet = Awaited<ReturnType<typeof fakeCip30>>;
async function fakeCip30() {
  return (await import('../packages/chain/src/testwallet.ts')).fakeCip30();
}

/** Stand in for a wallet extension: window.cardano.testwallet, with signing done by a throwaway key. */
async function withWallet(page: Page, w: FakeWallet) {
  await page.exposeFunction('__walletAddr', w.getChangeAddress);
  await page.exposeFunction('__walletSignData', w.signData);
  await page.addInitScript(() => {
    const x = window as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    (window as unknown as { cardano: object }).cardano = {
      testwallet: {
        name: 'Test wallet',
        icon: '',
        apiVersion: '0.1.0',
        enable: async () => ({
          getNetworkId: async () => 0,
          getChangeAddress: () => x.__walletAddr(),
          signData: (a: string, p: string) => x.__walletSignData(a, p),
          signTx: async () => {
            throw new Error('not used in test mode');
          },
        }),
      },
    };
  });
}

test("a company can pay from its own wallet, proven by the wallet's signature", async ({
  browser,
}) => {
  const { op, pages } = await parties(browser);
  await op.request.post('/api/sim/reset', { data: { container: C } }); // no terms yet, so the wallet can still be chosen
  const buyer = pages.Buyer;
  const w = await fakeCip30();
  await withWallet(buyer, w);
  await buyer.goto('/shipment');
  await buyer.getByRole('button', { name: 'Link Test wallet' }).click();
  await expect(buyer.getByText(/Payments for your company use your own wallet/)).toBeVisible();
  expect((await (await buyer.request.get('/api/wallet')).json()).wallet.address).toBe(w.bech32);

  // A signature from a different wallet is refused.
  const other = await fakeCip30();
  const { nonce } = await (
    await buyer.request.post('/api/wallet', { data: { step: 'nonce' } })
  ).json();
  const bad = await buyer.request.post('/api/wallet', {
    data: {
      step: 'link',
      address: await w.getChangeAddress(),
      signature: await other.signData('', nonce),
    },
  });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error).toMatch(/did not match/);

  // The operator runs the site but never holds a payment wallet.
  expect((await op.request.get('/api/wallet')).status()).toBe(403);

  // The linked wallet is also a way in: a fresh browser with no passkey signs in with it.
  const other2 = await (await browser.newContext()).newPage();
  await withWallet(other2, w);
  await other2.goto('/signin');
  await other2.getByRole('button', { name: 'Sign in with Test wallet' }).click();
  await other2.waitForURL(/\/shipment/);
  // ...and confirms a step with it instead of a fingerprint (here: nothing to sign yet, so the step itself refuses).
  const { id, nonce: n2 } = await (
    await other2.request.post('/api/auth', { data: { step: 'act-wallet-nonce' } })
  ).json();
  const step = await other2.request.post(`/api/shipments/${C}`, {
    data: {
      action: 'sign',
      walletProof: { id, address: await w.getChangeAddress(), signature: await w.signData('', n2) },
    },
  });
  expect((await step.json()).error).toBe('Nothing to sign');
  // A wallet nobody linked can't sign in.
  const stranger = await (await browser.newContext()).newPage();
  await withWallet(stranger, await fakeCip30());
  await stranger.goto('/signin');
  await stranger.getByRole('button', { name: 'Sign in with Test wallet' }).click();
  await expect(stranger.getByText(/No Beluga account uses this wallet/)).toBeVisible();

  await buyer.getByRole('button', { name: "Use Beluga's demo wallet instead" }).click();
  await expect(buyer.getByText(/Right now Beluga's demo wallet signs/)).toBeVisible();
});

test('an invited company can set up with a wallet instead of a fingerprint', async ({
  browser,
}) => {
  const { op, invite } = await parties(browser);
  await op.request.post('/api/sim/reset', { data: { container: C } });
  const page = await (await browser.newContext()).newPage();
  await withWallet(page, await fakeCip30());
  await page.goto(`/signin?code=${await invite('insurer')}`);
  await page.getByRole('button', { name: 'Or set up with Test wallet' }).click();
  await page.waitForURL(/\/insurer/);
  const { account } = await (await page.request.post('/api/auth', { data: { step: 'me' } })).json();
  expect(account.role).toBe('insurer');
});

test("the reefer's own system and a logger file sit beside the sensors as second witnesses", async ({
  browser,
  request,
}) => {
  const { op, pages } = await parties(browser);
  await op.request.post('/api/sim/reset', { data: { container: C } });
  await control(op, { speed: 120 });
  await expect.poll(async () => (await snapshot(op)).perNode.length, { timeout: 30_000 }).toBe(3);

  // Only a gateway with the key can send telemetry.
  const point = {
    ts: '2026-12-01T09:00:00Z',
    returnC: -21.9,
    supplyC: -23.5,
    setpointC: -22,
    alarms: [] as string[],
  };
  expect(
    (
      await request.post('/api/integrations/reefer', { data: { container: C, points: [point] } })
    ).status()
  ).toBe(401);
  // The simulator plays the reefer's telematics feed, so the dashboard shows it next to the three sensors.
  await expect
    .poll(async () => (await snapshot(op)).reefer.length, { timeout: 30_000 })
    .toBeGreaterThan(0);
  await op.goto('/');
  await expect(op.getByText("The reefer unit's own system")).toBeVisible();

  // A reefer alarm lands in the event log.
  const alarm = await request.post('/api/integrations/reefer', {
    headers: { 'x-beluga-key': 'e2e-reefer-key' },
    data: {
      container: C,
      source: 'carrier-test',
      points: [{ ...point, ts: '2026-12-01T09:30:00Z', alarms: ['HIGH TEMP'] }],
    },
  });
  expect((await alarm.json()).accepted).toBe(1);
  await expect
    .poll(async () =>
      (await snapshot(op)).events.some((e: { detail: string }) =>
        e.detail.includes('raised an alarm: HIGH TEMP')
      )
    )
    .toBe(true);

  // A company adds its USB logger's export; a file with no readings is refused in plain words.
  const csv = 'Time,Temp (C)\n2026-12-01T06:00Z,-21.8\n2026-12-01T06:30Z,-21.7\n';
  const up = await pages.Seller.request.post(
    `/api/integrations/logger?container=${C}&name=logger.csv`,
    { headers: { 'content-type': 'text/csv' }, data: csv }
  );
  expect(up.status()).toBe(200);
  expect((await up.json()).rows).toBe(2);
  expect(
    (
      await (
        await pages.Seller.request.post(`/api/integrations/logger?container=${C}`, {
          data: 'no data here',
        })
      ).json()
    ).error
  ).toMatch(/No rows/);
  const pack = await (await op.request.get(`/api/evidence/${C}`)).json();
  expect(pack.secondWitness.some((w: { source: string }) => w.source.startsWith('logger:'))).toBe(
    true
  );
});
