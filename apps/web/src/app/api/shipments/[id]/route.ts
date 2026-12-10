import { verifyPasskey } from "@/lib/passkey";
import { authError, requireAccount, AuthError } from "@/lib/auth";
import { validateTerms, type TermsInput } from "@/lib/terms";
import type { Role, StageId } from "@/lib/roles";
import { DEFAULT_BANDS, confirmHandover, disputeHandover, createAgreement, lockFunds, requestSummary, settleEscrow, shipment, signAgreement } from "@/lib/workflow";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { requireAccount(req); } catch (e) { return authError(e)!; }
  const { id } = await ctx.params;
  return Response.json(await shipment(id));
}

// POST { action, assertion, ... }. The role comes from the signed-in account, and every action needs a fresh
// fingerprint with one of that account's own passkeys.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json()) as { action: string; role?: Role; assertion?: never; stage?: StageId; amountAda?: number; reason?: string; sealNo?: string; terms?: Partial<TermsInput> };
  try {
    const account = requireAccount(req);
    if (!account || account.role === "operator" || account.role === "insurer") throw new AuthError(`The ${account?.role ?? "script"} can only view`, 403);
    if ((await verifyPasskey(req, `act:${account.id}`, body.assertion)) !== account.id) throw new AuthError("That fingerprint belongs to another account", 403);
    const role = account.role;
    switch (body.action) {
      case "create":
        if (role !== "seller") throw new Error("Only the seller proposes terms");
        // Older clients send only an amount; the rest falls back to the demo terms.
        await createAgreement(id, validateTerms({ product: "Frozen yellowfin tuna loins", quantityT: 18, bands: DEFAULT_BANDS, deadlineDays: 30, amountAda: body.amountAda ?? 50, ...body.terms }));
        break;
      case "sign":
        if (role !== "buyer" && role !== "forwarder") throw new Error("Only buyer and forwarder countersign");
        signAgreement(id, role);
        break;
      case "lock":
        if (role !== "buyer") throw new Error("Only the buyer locks funds");
        await lockFunds(id);
        break;
      case "handover":
        await confirmHandover(id, body.stage!, role, body.sealNo);
        break;
      case "dispute":
        disputeHandover(id, body.stage!, role, body.reason ?? "");
        break;
      case "close":
        if (role !== "buyer" && role !== "seller") throw new Error("Buyer or seller closes the voyage");
        requestSummary(id);
        break;
      case "settle":
        if (role !== "buyer") throw new Error("The buyer settles before the deadline");
        await settleEscrow(id);
        break;
      default:
        throw new Error("Unknown action");
    }
    return Response.json(await shipment(id));
  } catch (e) {
    const denied = authError(e);
    if (denied) return denied;
    console.error(`shipment ${id} ${body.action}:`, (e as Error).message);
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
