"use client";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

async function call(body: object) {
  const res = await fetch("/api/passkey", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error ?? "passkey error");
  return j;
}

/** Make sure this role has a passkey on this device, then ask for a fingerprint and return the assertion. */
export async function fingerprint(role: string) {
  const { registered } = await call({ step: "status", role });
  if (!registered) {
    const optionsJSON = await call({ step: "register-options", role });
    const response = await startRegistration({ optionsJSON });
    await call({ step: "register", role, response });
  }
  const optionsJSON = await call({ step: "auth-options", role });
  return startAuthentication({ optionsJSON });
}
