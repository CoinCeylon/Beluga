// Colombo -> Rotterdam via Suez, as port/sea waypoints. Positions at sea are
// interpolated for the demo; in production they come from the reefer's modem.
export const ROUTE: { name: string; lat: number; lon: number; port?: boolean }[] = [
  { name: 'Colombo', lat: 6.95, lon: 79.84, port: true },
  { name: 'Arabian Sea', lat: 10.5, lon: 66.0 },
  { name: 'Gulf of Aden', lat: 12.6, lon: 47.5 },
  { name: 'Bab-el-Mandeb', lat: 12.6, lon: 43.4 },
  { name: 'Jeddah', lat: 21.48, lon: 39.17, port: true },
  { name: 'Suez Canal', lat: 30.0, lon: 32.55 },
  { name: 'Port Said', lat: 31.26, lon: 32.3, port: true },
  { name: 'Crete', lat: 34.5, lon: 24.0 },
  { name: 'Strait of Gibraltar', lat: 35.95, lon: -5.6 },
  { name: 'Cape Finisterre', lat: 43.0, lon: -9.8 },
  { name: 'English Channel', lat: 50.2, lon: -1.0 },
  { name: 'Rotterdam', lat: 51.95, lon: 4.14, port: true },
];

export const VOYAGE_DAYS = 21;

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371,
    r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r,
    dLon = (b.lon - a.lon) * r;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const legs = ROUTE.slice(1).map((p, i) => km(ROUTE[i], p));
const total = legs.reduce((a, b) => a + b, 0);

/** Position and nearest waypoint name at a voyage fraction 0..1. */
export function positionAt(frac: number) {
  let d = Math.min(Math.max(frac, 0), 1) * total;
  for (let i = 0; i < legs.length; i++) {
    if (d <= legs[i] || i === legs.length - 1) {
      const t = legs[i] ? Math.min(d / legs[i], 1) : 0;
      const a = ROUTE[i],
        b = ROUTE[i + 1];
      return {
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
        leg: `${a.name} → ${b.name}`,
        near: t < 0.5 ? a : b,
      };
    }
    d -= legs[i];
  }
  return { lat: ROUTE.at(-1)!.lat, lon: ROUTE.at(-1)!.lon, leg: 'Arrived', near: ROUTE.at(-1)! };
}
