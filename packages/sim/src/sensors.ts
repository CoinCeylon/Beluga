import type { NodeId } from '@beluga/core';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Real sensors for nodes that run on hardware.
 *
 * HW_NODES maps node ids to a temperature source, comma separated:
 *   HW_NODES="A:ds18b20"                    first DS18B20 probe found on the 1-Wire bus
 *   HW_NODES="A:28-0316a2791eff,B:28-03..." a specific DS18B20 by its bus id
 *   HW_NODES="A:file:/tmp/t.txt"            any file holding a temperature in °C (for other sensors or tests)
 * Nodes not listed stay simulated, so one real probe can run next to two simulated ones.
 */
const W1 = process.env.W1_DIR ?? '/sys/bus/w1/devices';

export type Source = { kind: 'ds18b20'; id?: string } | { kind: 'file'; path: string };

export function parseHwNodes(spec = process.env.HW_NODES ?? ''): Partial<Record<NodeId, Source>> {
  const out: Partial<Record<NodeId, Source>> = {};
  for (const part of spec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [node, ...rest] = part.split(':');
    const src = rest.join(':');
    if (!['A', 'B', 'C'].includes(node)) throw new Error(`HW_NODES: unknown node "${node}"`);
    if (src.startsWith('file:')) out[node as NodeId] = { kind: 'file', path: src.slice(5) };
    else if (src === 'ds18b20' || src === '') out[node as NodeId] = { kind: 'ds18b20' };
    else if (src.startsWith('28-')) out[node as NodeId] = { kind: 'ds18b20', id: src };
    else throw new Error(`HW_NODES: unknown source "${src}" for node ${node}`);
  }
  return out;
}

/** °C from the source, or undefined if the sensor can't be read (the node then stays silent). */
export function readTemp(src: Source): number | undefined {
  try {
    if (src.kind === 'file') {
      const t = Number(readFileSync(src.path, 'utf8').trim());
      return Number.isFinite(t) ? t : undefined;
    }
    const id = src.id ?? readdirSync(W1).find((d) => d.startsWith('28-'));
    if (!id) return undefined;
    // Newer kernels expose "temperature" in millidegrees; older ones only w1_slave ("... YES" then "t=-18125").
    try {
      const t = Number(readFileSync(join(W1, id, 'temperature'), 'utf8').trim()) / 1000;
      if (Number.isFinite(t)) return t;
    } catch {}
    const raw = readFileSync(join(W1, id, 'w1_slave'), 'utf8');
    if (!raw.includes('YES')) return undefined; // CRC failed
    const m = raw.match(/t=(-?\d+)/);
    return m ? Number(m[1]) / 1000 : undefined;
  } catch {
    return undefined;
  }
}
