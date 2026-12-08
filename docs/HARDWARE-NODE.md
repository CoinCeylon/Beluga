# Plugging in a real sensor node

The simulator in `packages/sim` sends exactly what a real node sends. The server never knows the difference: it checks each reading's ed25519 signature against the node's registered key and checks the hash chain. So a real node can replace a simulated one at any time, one node at a time.

## Option 1 (recommended): Raspberry Pi + DS18B20 probes

The Pi runs our own node code, so signing, hash chain, countersigning and the offline outbox are already done. You only wire the probes.

**Parts:** Raspberry Pi 4, 1 to 3 waterproof DS18B20 probes, one 4.7 kΩ resistor, jumper wires.

**Wiring (all probes share the bus):** red to 3.3 V (pin 1), black to GND (pin 6), yellow (data) to GPIO4 (pin 7), and the 4.7 kΩ resistor between data and 3.3 V.

**Enable 1-Wire:** add `dtoverlay=w1-gpio` to `/boot/firmware/config.txt` (older images: `/boot/config.txt`) and reboot. Then:

```bash
ls /sys/bus/w1/devices/            # one 28-xxxxxxxxxxxx folder per probe
cat /sys/bus/w1/devices/28-*/temperature   # millidegrees, e.g. -18125
```

**Run the node software on the Pi** (Node.js 22, pnpm, this repo):

```bash
pnpm install
# Node A reads the first probe; B and C stay simulated.
HW_NODES="A:ds18b20" INGEST_URL=http://<laptop-ip>:3000/api/ingest pnpm sim
# Three probes, one per node:
HW_NODES="A:28-0316a2791eff,B:28-0316a27a11ff,C:28-0316a27b22ff" INGEST_URL=http://<laptop-ip>:3000/api/ingest pnpm sim
```

The dashboard then shows the real temperature for those nodes. A probe that can't be read makes its node go silent, which the 2-of-3 rule already handles. Any other sensor works through a file: `HW_NODES="A:file:/run/temp.txt"`, where another program writes the temperature in °C.

**Demo tip:** at room temperature a probe reads about +28 °C, far above the −18 °C limit. Put it in a freezer, or in ice with salt (about −10 to −20 °C), and take it out on stage to trigger a real excursion.

## Option 2: ESP32 node

Possible, but the signing has to be ported to C++. Budget about a day. Each reading must be byte-for-byte identical to what `packages/core` signs:

1. **Body:** the reading object without `sig` (fields in `packages/core/src/reading.ts`: `v, container, node, seq, ts, t_air_c, t_probe_c, rh, case_c, door, tilt_deg, lat, lon, prev`).
2. **Canonical JSON:** keys sorted alphabetically, no spaces, numbers written the way JavaScript writes them (`-19.75`, not `-19.750`; `22`, not `22.0`). Round to 2 decimals first.
3. **Signature:** ed25519 over those bytes, as hex in `sig`. The rweather Arduino *Crypto* library has Ed25519 and BLAKE2b.
4. **Hash chain:** `prev` = blake2b-256 hex of the previous reading's canonical body (first reading: 64 zeros).
5. **Register** the public key once: `POST /api/nodes` with `{"container":"MSKU1234567","nodes":{"A":"<pubkey hex>"}}`.
6. **Send:** `POST /api/ingest` with `{"readings":[...],"attestations":[]}`, or publish to MQTT topic `cp/<container>/<node>/reading`.

Countersignatures (attestations) are optional per node; a node without them shows "0/2 countersigned" but still counts.

Test vectors: run `pnpm --filter @beluga/core test` and compare your C++ output against the same reading.
