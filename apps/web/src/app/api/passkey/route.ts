import { authenticationOptions, hasPasskey, register, registrationOptions } from "@/lib/passkey";
import type { Role } from "@/lib/roles";

// POST { step: "register-options" | "register" | "auth-options", role, response? }
export async function POST(req: Request) {
  const { step, role, response } = (await req.json()) as { step: string; role: Role; response?: unknown };
  try {
    if (step === "status") return Response.json({ registered: hasPasskey(role) });
    if (step === "register-options") return Response.json(await registrationOptions(req, role));
    if (step === "register") { await register(req, role, response as never); return Response.json({ ok: true }); }
    if (step === "auth-options") return Response.json(await authenticationOptions(req, role));
    return Response.json({ error: "unknown step" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
