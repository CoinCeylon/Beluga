import type { NodeId } from '@beluga/core';

export type Scenario = 'normal' | 'door_open' | 'compressor_weak' | 'compressor_fail';
export type NodeFault = 'none' | 'tamper' | 'dead';

export interface Control {
  scenario: Scenario;
  fault: NodeFault; // applies to node C
  offline: boolean;
  paused: boolean;
  speed: number; // voyage minutes per tick
  reset?: number; // changes when the app starts a new voyage
  failAtDay?: number | null; // failure-voyage preset: compressor dies on this voyage day
}

export const DEFAULT_CONTROL: Control = {
  scenario: 'normal',
  fault: 'none',
  offline: false,
  paused: false,
  speed: 30,
};

const SETPOINT = -22;
// Door-end node runs a little warmer than the evaporator end, like a real reefer.
export const OFFSET: Record<NodeId, number> = { A: -0.3, B: 0, C: 0.6 };

/** Shared cargo air temperature; evolves each tick from the scenario. */
export class Container {
  air = SETPOINT;
  doorTicks = 0;
  lastScenario: Scenario = 'normal';
  /** Ticks left of the jolt when someone moves node C (tamper starts). */
  tiltTicks = 0;
  lastFault: Control['fault'] = 'none';

  step(c: Control, minutes: number) {
    // Door opening is one event per button press, not a loop.
    if (c.scenario === 'door_open' && this.lastScenario !== 'door_open') this.doorTicks = 3;
    this.lastScenario = c.scenario;
    if (c.fault === 'tamper' && this.lastFault !== 'tamper') this.tiltTicks = 2;
    else if (this.tiltTicks > 0) this.tiltTicks--;
    this.lastFault = c.fault;
    if (this.doorTicks > 0) {
      this.air += 2.5; // warm air rushes in; roughly the same whatever the tick length
      this.doorTicks--;
    } else if (c.scenario === 'compressor_weak') {
      // Losing capacity slowly: warms about 0.4 °C per hour, hours before it crosses the limit.
      this.air = Math.min(this.air + 0.2 * (minutes / 30), -2);
    } else if (c.scenario === 'compressor_fail') {
      this.air = Math.min(this.air + 1.2 * (minutes / 30), -2); // warms toward ambient
    } else {
      this.air += (SETPOINT - this.air) * Math.min(0.35 * (minutes / 30), 1); // recovers to setpoint
    }
    return this.doorTicks > 0;
  }

  /** A real probe leads: set the shared air so that `node` would read `t`, and the simulated nodes sit around it. */
  follow(node: NodeId, t: number) {
    this.air = t - OFFSET[node];
  }

  sense(node: NodeId, c: Control) {
    const noise = () => (Math.random() - 0.5) * 0.4;
    let air = this.air + OFFSET[node] + noise();
    // Tamper: someone moved node C next to the evaporator outlet, so it reads cold whatever happens.
    if (node === 'C' && c.fault === 'tamper') air = SETPOINT - 2 + noise();
    const probe = air - 0.6 + noise() / 2; // product core lags the air
    return {
      t_air_c: round(air),
      t_probe_c: round(probe),
      rh: round(70 + Math.random() * 4),
      case_c: round(10 + Math.random() * 3), // Peltier-regulated electronics case
      // Moving a node to fake its readings means picking it up: its motion sensor logs the tilt.
      tilt_deg:
        node === 'C' && this.tiltTicks > 0
          ? round(35 + Math.random() * 10)
          : round(1 + Math.random() * 1.5),
    };
  }
}

const round = (x: number) => Math.round(x * 100) / 100;
