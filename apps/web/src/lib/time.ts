// Times are stored and signed in UTC (ISO 8601). People read them in the team's time zone, which is the same on
// the server and in the browser, so server-rendered and client-rendered pages always agree.
// Set NEXT_PUBLIC_BELUGA_TZ (an IANA zone such as Europe/Amsterdam) in .env to change it; default Sri Lanka.
export const TZ = process.env.NEXT_PUBLIC_BELUGA_TZ || 'Asia/Colombo';

/** Short label for the zone, e.g. "SL time" or "GMT+1". */
export const TZ_LABEL =
  TZ === 'Asia/Colombo'
    ? 'SL time'
    : (new Intl.DateTimeFormat('en-GB', { timeZone: TZ, timeZoneName: 'short' })
        .formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName')?.value ?? TZ);

const parts = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const o = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value])
  );
  return o as Record<'year' | 'month' | 'day' | 'hour' | 'minute', string>;
};

/** "2026-12-08 14:44" in the team's zone. */
export function localTime(iso: string | null | undefined): string {
  const p = iso ? parts(iso) : null;
  return p ? `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}` : '–';
}

/** "12-08 14:44" in the team's zone, for dense lists. */
export function localShort(iso: string | null | undefined): string {
  const p = iso ? parts(iso) : null;
  return p ? `${p.month}-${p.day} ${p.hour}:${p.minute}` : '–';
}

/** "8 Dec 14:44" in the team's zone, for sentences. */
export function localWords(iso: string | null | undefined): string {
  const p = iso ? parts(iso) : null;
  if (!p) return '–';
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    Number(p.month) - 1
  ];
  return `${Number(p.day)} ${m} ${p.hour}:${p.minute}`;
}
