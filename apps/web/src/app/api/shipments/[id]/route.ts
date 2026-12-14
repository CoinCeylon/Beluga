import { AuthError, authError, demoMode, requireAccount } from '@/lib/auth';
import { addManualReading, countersignManualReading } from '@/lib/manual';
import { verifyPasskey } from '@/lib/passkey';
import type { Role, StageId } from '@/lib/roles';
import { route } from '@/lib/route';
import { validateTerms, type TermsInput } from '@/lib/terms';
import { accountIdForWallet, verifyWalletProof, type WalletProof } from '@/lib/wallets';
import {
  DEFAULT_BANDS,
  confirmHandover,
  confirmWitnessSummary,
  createAgreement,
  disputeHandover,
  lockFunds,
  lodgeClaim,
  requestSummary,
  settleEscrow,
  shipment,
  signAgreement,
  submitSigned,
} from '@/lib/workflow';

async function handleGET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireAccount(req);
  } catch (e) {
    return authError(e)!;
  }
  const { id } = await ctx.params;
  return Response.json(await shipment(id));
}

// POST { action, assertion, ... }. The role comes from the signed-in account, and every action needs a fresh
// fingerprint with one of that account's own passkeys.
async function handlePOST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json()) as {
    action: string;
    role?: Role;
    assertion?: never;
    stage?: StageId;
    amountAda?: number;
    reason?: string;
    sealNo?: string;
    terms?: Partial<TermsInput>;
    witnessSet?: string;
    walletProof?: Partial<WalletProof>;
    demo?: boolean;
    tempC?: number;
    note?: string;
    readingId?: number;
  };
  try {
    const account = requireAccount(req);
    if (!account || account.role === 'operator' || account.role === 'insurer')
      throw new AuthError(`The ${account?.role ?? 'script'} can only view`, 403);
    // Second half of a lock or settlement in the buyer's own wallet: the fingerprint was given for the first
    // half, and the wallet's own signature is checked by the network when the transaction is submitted.
    if (body.action === 'submit-signed') {
      if (typeof body.witnessSet !== 'string' || !/^[0-9a-f]+$/i.test(body.witnessSet))
        throw new Error('No wallet signature');
      await submitSigned(id, account.id, body.witnessSet);
      return Response.json(await shipment(id));
    }
    if (demoMode() && body.demo === true) {
      // Hosted demo for judges: the one-click demo accounts confirm steps without a fingerprint.
    } else if (body.walletProof) {
      // Confirmed with the company's linked wallet instead of a fingerprint.
      const w = await verifyWalletProof(body.walletProof, account.id);
      if (accountIdForWallet(w.pkh) !== account.id)
        throw new AuthError('That wallet is not linked to your company', 403);
    } else if ((await verifyPasskey(req, `act:${account.id}`, body.assertion)) !== account.id)
      throw new AuthError('That fingerprint belongs to another account', 403);
    const role = account.role;
    let sign: string | { sign: string } = '';
    switch (body.action) {
      case 'create':
        if (role !== 'seller') throw new Error('Only the seller proposes terms');
        // Older clients send only an amount; the rest falls back to the demo terms.
        await createAgreement(
          id,
          validateTerms({
            product: 'Frozen yellowfin tuna loins',
            quantityT: 18,
            bands: DEFAULT_BANDS,
            deadlineDays: 30,
            incoterm: 'CIF',
            claimWindowMin: 2880,
            amountAda: body.amountAda ?? 50,
            ...body.terms,
          })
        );
        break;
      case 'sign':
        if (role !== 'buyer' && role !== 'forwarder')
          throw new Error('Only buyer and forwarder countersign');
        signAgreement(id, role);
        break;
      case 'lock':
        if (role !== 'buyer') throw new Error('Only the buyer locks funds');
        sign = await lockFunds(id, account.id);
        break;
      case 'handover':
        await confirmHandover(id, body.stage!, role, body.sealNo);
        break;
      case 'dispute':
        disputeHandover(id, body.stage!, role, body.reason ?? '');
        break;
      case 'close':
        if (role !== 'buyer' && role !== 'seller')
          throw new Error('Buyer or seller closes the voyage');
        requestSummary(id);
        break;
      case 'manual-reading':
        addManualReading(id, role, account.id, Number(body.tempC), String(body.note ?? ''));
        break;
      case 'countersign-reading':
        countersignManualReading(id, Number(body.readingId), role, account.id);
        break;
      case 'confirm-summary':
        if (role !== 'buyer' && role !== 'forwarder')
          throw new Error('The forwarder or the buyer confirms the voyage summary');
        confirmWitnessSummary(id, role);
        break;
      case 'settle':
        if (role !== 'buyer') throw new Error('The buyer releases the payment');
        sign = await settleEscrow(id, account.id, 'buyer');
        break;
      case 'collect':
        if (role !== 'seller') throw new Error('Only the seller collects after the deadline');
        sign = await settleEscrow(id, account.id, 'seller');
        break;
      case 'claim':
        if (role !== 'buyer') throw new Error('The buyer raises quality claims');
        await lodgeClaim(id, body.reason ?? '');
        break;
      default:
        throw new Error('Unknown action');
    }
    // When the buyer pays from their own wallet, the page asks the wallet to sign this, then sends "submit-signed".
    return Response.json({ ...(await shipment(id)), ...(typeof sign === 'object' ? sign : {}) });
  } catch (e) {
    const denied = authError(e);
    if (denied) return denied;
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

export const GET = route('shipments', handleGET);
export const POST = route('shipments', handlePOST);
