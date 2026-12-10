import { AuthError, authError, requireAccount } from '@/lib/auth';
import { chainEnabled } from '@/lib/chainctx';
import { route } from '@/lib/route';
import { linkWallet, linkedWallet, unlinkWallet, walletNonce } from '@/lib/wallets';

function party(req: Request) {
  const account = requireAccount(req);
  if (!account || !['buyer', 'seller', 'forwarder'].includes(account.role))
    throw new AuthError('Only the trading companies use a payment wallet', 403);
  return account;
}

async function handleGET(req: Request) {
  try {
    const account = party(req);
    return Response.json({ wallet: linkedWallet(account.id), chainEnabled: chainEnabled() });
  } catch (e) {
    return authError(e) ?? Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

// POST { step: "nonce" } → { nonce }; { step: "link", address, signature: { signature, key } }; { step: "unlink" }
async function handlePOST(req: Request) {
  try {
    const account = party(req);
    const body = (await req.json()) as {
      step: string;
      address?: string;
      signature?: { signature: string; key: string };
    };
    if (body.step === 'nonce') return Response.json({ nonce: await walletNonce(account.id) });
    if (body.step === 'link') {
      if (!body.address || !body.signature?.signature || !body.signature?.key)
        throw new Error('Missing wallet signature');
      const w = await linkWallet(account.id, body.address, body.signature);
      return Response.json({ wallet: { address: w.address } });
    }
    if (body.step === 'unlink') {
      unlinkWallet(account.id);
      return Response.json({ wallet: null });
    }
    throw new Error('Unknown step');
  } catch (e) {
    return authError(e) ?? Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

export const GET = route('wallet', handleGET);
export const POST = route('wallet', handlePOST);
