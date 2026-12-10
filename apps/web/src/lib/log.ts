// Structured server logging, with no extra dependency.
// - One JSON object per line in production (easy to ship to any log store); short readable lines in development.
// - LOG_LEVEL=debug|info|warn|error (default info). Child loggers carry context such as the request id.
// - Values under keys that look secret (mnemonic, seed, token, signature, cookie, code ...) are never written.

type Level = 'debug' | 'info' | 'warn' | 'error';
const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SECRET =
  /mnemonic|seed|secret|token|password|signature|cookie|authorization|assertion|witness|invite|^code$/i;

const min = (): number => RANK[(process.env.LOG_LEVEL as Level) ?? 'info'] ?? RANK.info;
const pretty = () => process.env.NODE_ENV !== 'production' && process.env.LOG_FORMAT !== 'json';

export type Fields = Record<string, unknown>;

/** Copies fields for logging: secrets masked, errors turned into message + stack, long strings cut. */
export function redact(v: unknown, key = '', depth = 0): unknown {
  if (key && SECRET.test(key)) return '[redacted]';
  if (v instanceof Error)
    return { name: v.name, message: v.message, stack: v.stack?.split('\n').slice(0, 6).join('\n') };
  if (typeof v === 'string') return v.length > 500 ? `${v.slice(0, 500)}…` : v;
  if (v === null || typeof v !== 'object') return v;
  if (depth > 4) return '[deep]';
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => redact(x, '', depth + 1));
  return Object.fromEntries(
    Object.entries(v as Fields).map(([k, x]) => [k, redact(x, k, depth + 1)])
  );
}

function write(level: Level, msg: string, ctx: Fields, fields?: Fields) {
  if (RANK[level] < min()) return;
  const all = redact({ ...ctx, ...fields }) as Fields;
  const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  if (pretty()) {
    const extra = Object.entries(all)
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(' ');
    out(`${level.toUpperCase().padEnd(5)} ${msg}${extra ? `  ${extra}` : ''}`);
  } else out(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...all }));
}

export interface Logger {
  debug(msg: string, fields?: Fields): void;
  info(msg: string, fields?: Fields): void;
  warn(msg: string, fields?: Fields): void;
  error(msg: string, fields?: Fields): void;
  child(ctx: Fields): Logger;
}

function make(ctx: Fields): Logger {
  return {
    debug: (m, f) => write('debug', m, ctx, f),
    info: (m, f) => write('info', m, ctx, f),
    warn: (m, f) => write('warn', m, ctx, f),
    error: (m, f) => write('error', m, ctx, f),
    child: (more) => make({ ...ctx, ...more }),
  };
}

export const log = make({});
