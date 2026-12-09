# Plugging in a real sensor node

Final version, 9 Dec 2026. Deadline for real probes: **Thu 10 Dec night**. If they are not working by then, the demo stays on simulated nodes and nothing else changes.

**What is real and what stays simulated on the Pi:** temperature comes from the DS18B20 probes. Door (reed switch), tilt (accelerometer), humidity and the reefer's GPS stay simulated, because those parts were cut on 8 Dec. Signing, the hash chain, countersigning, the offline outbox and the hourly satellite summary run the same code for real and simulated nodes.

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

**Check it:** with the app and `pnpm sim` running, `pnpm field-tests --hardware T2 T9` asks you to warm, then unplug, one probe and checks the dashboard reacts. Write the result in [tests.md](tests.md).

**Demo tip:** at room temperature a probe reads about +28 °C, far above the −18 °C limit. Put it in a freezer, or in ice with salt (about −10 to −20 °C), and take it out on stage to trigger a real excursion.

## Option 2: ESP32 node

Possible, but the signing has to be ported to C++. Budget about a day. Each reading must be byte-for-byte identical to what `packages/core` signs:

1. **Body:** the reading object without `sig` (fields in `packages/core/src/reading.ts`: `v, container, node, seq, ts, t_air_c, t_probe_c, rh, case_c, door, tilt_deg, lat, lon, prev`).
2. **Canonical JSON:** keys sorted alphabetically, no spaces, numbers written the way JavaScript writes them (`-19.75`, not `-19.750`; `22`, not `22.0`). Round to 2 decimals first.
3. **Signature:** ed25519 over those bytes, as hex in `sig`. The rweather Arduino *Crypto* library has Ed25519 and BLAKE2b.
4. **Hash chain:** `prev` = blake2b-256 hex of the previous reading's canonical body (first reading: 64 zeros).
5. **Register** the public key once: `POST /api/nodes` with `{"container":"MSKU1234567","nodes":{"A":"<pubkey hex>"}}`.
6. **Send:** `POST /api/ingest` with `{"readings":[...],"attestations":[]}`, or publish to MQTT topic `cp/<container>/<node>/reading`.

7. **Hourly summary at sea (optional):** when the node has no link, send one signed summary per hour to `POST /api/satellite`: body `{v,c,t,n,lo,hi,avg,door,tilt,seq}` (see `packages/core/src/satellite.ts`), each node signs its canonical bytes, `sigs: [{n, s}]`. The server needs 2 valid node signatures. About 320 bytes with three signatures, small enough for an Iridium short-burst message.

Countersignatures (attestations) are optional per node; a node without them shows "0/2 countersigned" but still counts.

## Test vectors

[`docs/test-vectors.json`](test-vectors.json) has everything a port must reproduce byte for byte: canonical JSON cases (key order, number format, unicode), two chained readings with their canonical string, BLAKE2b-256 hash and Ed25519 signature, a countersignature, a satellite summary, and the empty-input digests. The keys are the public RFC 8032 test keys, so you can check your Ed25519 library against the RFC first.

The core tests regenerate the vectors and fail if the file and the code disagree, so the file stays correct: `pnpm --filter @beluga/core test`. After changing the reading format, run `pnpm --filter @beluga/core vectors` and commit the new file.

## Tests

T1–T9 from the IoT guide, what each one checks and the results so far are in [tests.md](tests.md). `pnpm field-tests` runs T2–T9 against a running app.
