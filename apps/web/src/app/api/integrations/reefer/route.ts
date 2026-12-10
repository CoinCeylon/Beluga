import { addTelemetry, checkGatewayKey, validPoint } from '@/lib/reefer';
import { route } from '@/lib/route';

// POST from a reefer telematics gateway (the carrier's platform, or a small bridge script that polls it).
// Header x-beluga-key: BELUGA_REEFER_KEY. Body:
// { container: "MSKU1234567", source: "carrier-telematics", points: [{ ts, supplyC, returnC, setpointC, alarms: ["HIGH TEMP"], lat, lon }] }
async function handlePOST(req: Request) {
  if (!checkGatewayKey(req))
    return Response.json({ error: 'Unknown gateway key' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as {
    container?: string;
    source?: string;
    points?: unknown[];
  } | null;
  if (!body?.container || !/^[A-Z]{4}\d{7}$/.test(body.container))
    return Response.json(
      { error: 'container must be an ISO 6346 number like MSKU1234567' },
      { status: 400 }
    );
  const points = Array.isArray(body.points) ? body.points : [];
  if (!points.length || points.length > 5000)
    return Response.json({ error: 'Send 1 to 5000 points' }, { status: 400 });
  const bad = points.findIndex((p) => !validPoint(p));
  if (bad >= 0)
    return Response.json(
      { error: `Point ${bad} needs a valid ts and a supplyC or returnC number` },
      { status: 400 }
    );
  const source =
    String(body.source ?? 'reefer')
      .replace(/[^\w.-]/g, '')
      .slice(0, 40) || 'reefer';
  return Response.json(addTelemetry(body.container, source, points as never));
}

export const POST = route('integrations/reefer', handlePOST);
