import { test, expect, type Page } from "@playwright/test";

const C = "MSKU1234567";

async function passkeys(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}
const control = (page: Page, body: object) => page.request.post("/api/sim/control", { data: { container: C, ...body } });
const snapshot = async (page: Page) => (await page.request.get(`/api/containers/${C}`)).json();

test("live dashboard shows three verified nodes", async ({ page }) => {
  await control(page, { speed: 240 });
  await page.goto("/");
  await expect(page.getByText("Nodes in the container")).toBeVisible();
  await expect.poll(async () => (await snapshot(page)).perNode.length, { timeout: 30_000 }).toBe(3);
  await expect.poll(async () => { const s = await snapshot(page); return s.totals.readings > 0 && s.totals.sigOk === s.totals.readings; }).toBe(true);
});

test("full shipment: agree, lock, hand over, settle, verify evidence", async ({ page }) => {
  await passkeys(page);
  await page.request.post("/api/sim/reset", { data: { container: C } });
  await control(page, { speed: 240 });
  await expect.poll(async () => (await snapshot(page)).perNode.length, { timeout: 30_000 }).toBe(3);
  await page.goto("/shipment");
  const role = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const act = async (name: string | RegExp, scope = page.locator("main")) => {
    await scope.getByRole("button", { name }).first().click();
    await expect(page.locator("main button:disabled")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator("header p.text-bad")).toHaveCount(0);
  };
  const handover = (label: string) => act("Confirm", page.locator("li", { hasText: label }));

  await role("Seller");
  await act(/Propose terms/);
  await role("Freight forwarder");
  await act("Sign terms");
  await role("Buyer");
  await act("Sign terms");
  await act(/Lock \d+ tADA/);
  await expect(page.getByText(/locked/i).first()).toBeVisible();

  await role("Seller");
  await page.getByLabel("Container seal number").fill("MLCN4471203");
  await handover("Packed and sealed");
  await expect(page.getByText("MLCN4471203").first()).toBeVisible();
  await role("Freight forwarder");
  await handover("Packed and sealed");
  await handover("Loaded on vessel");

  // Delivery is refused while the ship is at sea.
  await page.locator("li", { hasText: "Delivered to buyer" }).getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator("header p.text-bad")).toContainText("still at sea");

  await expect.poll(async () => (await snapshot(page)).readings.at(-1)?.ts ?? "", { timeout: 120_000, intervals: [2000] }).toMatch(/^2026-12-2[2-9]/);
  await handover("Delivered to buyer");
  await role("Buyer");
  await handover("Delivered to buyer");
  await act(/Close voyage/);
  await expect(page.getByRole("button", { name: "Release payment" })).toBeVisible({ timeout: 30_000 });
  await act("Release payment");
  await expect(page.getByText("to the seller").first()).toBeVisible();

  await page.getByRole("button", { name: "Check it now" }).click();
  await expect(page.getByText("Reading signatures")).toBeVisible();
  await expect(page.locator("main li .text-bad")).toHaveCount(0);

  await page.goto("/insurer");
  await expect(page.getByText("No excursion")).toBeVisible();

  await page.getByRole("link", { name: /Claim report/ }).click();
  await expect(page.getByRole("heading", { name: "What happened" })).toBeVisible();
  await expect(page.getByText(/escrow settled automatically/)).toBeVisible();
  await expect(page.getByText(/seal MLCN4471203/).first()).toBeVisible();
});

test("a refused handover is marked disputed and custody moves on", async ({ page }) => {
  await passkeys(page);
  await page.request.post("/api/sim/reset", { data: { container: C } });
  await control(page, { speed: 60 });
  await expect.poll(async () => (await snapshot(page)).perNode.length, { timeout: 30_000 }).toBe(3);
  await page.goto("/shipment");
  const role = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const act = async (name: string | RegExp, scope = page.locator("main")) => {
    await scope.getByRole("button", { name }).first().click();
    await expect(page.locator("main button:disabled")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator("header p.text-bad")).toHaveCount(0);
  };
  const sealed = page.locator("li", { hasText: "Packed and sealed" });

  // Agreement wizard: the seller sets their own amount and bands.
  await role("Seller");
  await page.getByLabel("Payment locked by the buyer (tADA)").fill("40");
  await page.getByLabel("Band 2 seller percent").fill("90");
  await act(/Propose terms \(40 tADA\)/);
  await expect(page.getByText("90%", { exact: true })).toBeVisible();
  await role("Freight forwarder"); await act("Sign terms");
  await role("Buyer"); await act("Sign terms"); await act(/Lock 40 tADA/);
  await role("Seller");
  await page.getByLabel("Container seal number").fill("MLCN4471203");
  await act("Confirm", sealed);

  await role("Freight forwarder");
  await sealed.getByRole("button", { name: "Refuse" }).click();
  await sealed.getByLabel("Reason for refusing").fill("Seal number on the door does not match the papers");
  await act(/Refuse with fingerprint/, sealed);
  await expect(sealed.getByText(/Disputed by the freight forwarder/)).toBeVisible();

  // The dispute closes the record, so the next handover can go ahead.
  await act("Confirm", page.locator("li", { hasText: "Loaded on vessel" }));

  await page.goto("/insurer");
  await expect(page.getByText(/Disputed by Lanka Reefer Logistics/)).toBeVisible();
  await page.goto("/insurer/report");
  await expect(page.getByText(/was disputed by Lanka Reefer Logistics/)).toBeVisible();
});
