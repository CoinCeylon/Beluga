import { requirePasskey } from "@/lib/passkey";
import { validateTerms, type TermsInput } from "@/lib/terms";
import type { Role, StageId } from "@/lib/roles";
import { DEFAULT_BANDS, confirmHandover, disputeHandover, createAgreement, lockFunds, requestSummary, settleEscrow, shipment, signAgreement } from "@/lib/workflow";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return Response.json(await shipment(id));
}

// POST { action, role, assertion, ... } — every action needs a fresh fingerprint (passkey) by that role.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json()) as { action: string; role: Role; assertion?: never; stage?: StageId; amountAda?: number; reason?: string; sealNo?: string; terms?: Partial<TermsInput> };
  try {
    if (body.role === "insurer") throw new Error("The insurer can only view");
    await requirePasskey(req, body.role, body.assertion);
    switch (body.action) {
      case "create":
        if (body.role !== "seller") throw new Error("Only the seller proposes terms");
        // Older clients send only an amount; the rest falls back to the demo terms.
        await createAgreement(id, validateTerms({ product: "Frozen yellowfin tuna loins", quantityT: 18, bands: DEFAULT_BANDS, deadlineDays: 30, amountAda: body.amountAda ?? 50, ...body.terms }));
        break;
      case "sign":
        if (body.role !== "buyer" && body.role !== "forwarder") throw new Error("Only buyer and forwarder countersign");
        signAgreement(id, body.role);
        break;
      case "lock":
        if (body.role !== "buyer") throw new Error("Only the buyer locks funds");
        await lockFunds(id);
        break;
      case "handover":
        await confirmHandover(id, body.stage!, body.role, body.sealNo);
        break;
      case "dispute":
        disputeHandover(id, body.stage!, body.role, body.reason ?? "");
        break;
      case "close":
        if (body.role !== "buyer" && body.role !== "seller") throw new Error("Buyer or seller closes the voyage");
        requestSummary(id);
        break;
      case "settle":
        if (body.role !== "buyer") throw new Error("The buyer settles before the deadline");
        await settleEscrow(id);
        break;
      default:
        throw new Error("Unknown action");
    }
    return Response.json(await shipment(id));
  } catch (e) {
    console.error(`shipment ${id} ${body.action} by ${body.role}:`, (e as Error).message);
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
