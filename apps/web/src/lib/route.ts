import { randomBytes } from 'node:crypto';
import 'server-only';
import { log, type Logger } from './log';

/** Routes the simulator or the page calls every few seconds: their successes are logged at debug level only. */
const NOISY = new Set(['ingest', 'nodes', 'summary', 'satellite', 'sim/control', 'containers']);

/**
 * Wraps an API route: gives each request an id (kept from x-request-id when a proxy set one), logs method,
 * path, status and duration, and turns an unexpected throw into a plain 500 that names the request id, so a
 * person can quote it and the log line can be found.
 */
export function route<C>(
  name: string,
  handler: (req: Request, ctx: C) => Promise<Response> | Response
): (req: Request, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    const requestId = req.headers.get('x-request-id') ?? randomBytes(6).toString('hex');
    const started = performance.now();
    const rlog: Logger = log.child({ requestId, route: name });
    let res: Response;
    try {
      res = await handler(req, ctx);
    } catch (e) {
      rlog.error('request failed', { method: req.method, error: e });
      res = Response.json(
        { error: `Something went wrong on our side (request ${requestId}). Try again.` },
        { status: 500 }
      );
    }
    const ms = Math.round(performance.now() - started);
    const fields = { method: req.method, path: new URL(req.url).pathname, status: res.status, ms };
    if (res.status >= 500) rlog.error('request', fields);
    else if (res.status === 401 && req.method === 'GET') rlog.debug('not signed in', fields);
    else if (res.status >= 400) {
      const error = await res
        .clone()
        .json()
        .then((j: { error?: string }) => j.error)
        .catch(() => undefined);
      rlog.warn('request refused', { ...fields, error });
    } else if (req.method === 'GET' || NOISY.has(name)) rlog.debug('request', fields);
    else rlog.info('request', fields);
    try {
      res.headers.set('x-request-id', requestId);
    } catch {
      /* immutable headers (redirects): the id is still in the log */
    }
    return res;
  };
}
