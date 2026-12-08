"use client";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

async function call(body: object) {
  const res = await fetch("/api/passkey", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error ?? "passkey error");
  return j;
}

async function registerThisDevice(role: string) {
  const optionsJSON = await call({ step: "register-options", role });
  const response = await startRegistration({ optionsJSON });
  await call({ step: "register", role, response });
}

/** Make sure this role has a passkey on this device, then ask for a fingerprint and return the assertion. */
export async function fingerprint(role: string) {
  const { registered } = await call({ step: "status", role });
  if (!registered) await registerThisDevice(role);
  try {
    return await startAuthentication({ optionsJSON: await call({ step: "auth-options", role }) });
  } catch (e) {
    // The role's passkey lives on another device (e.g. set up on the laptop, now on a phone):
    // enrol this device too, then ask again. Demo rule: any device can enrol a role.
    if (!registered || (e as Error).name !== "NotAllowedError") throw e;
    await registerThisDevice(role);
    return startAuthentication({ optionsJSON: await call({ step: "auth-options", role }) });
  }
}
