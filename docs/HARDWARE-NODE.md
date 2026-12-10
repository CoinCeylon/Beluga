# Plugging in a real sensor node

A step-by-step guide for the team member who builds the real temperature node. You don't need to
know the rest of the code base. Follow the sections in order: most people finish in an afternoon.

**Deadline: Thu 10 Dec night.** If the real node isn't working by then, the demo stays on simulated
nodes and nothing else changes. Whatever happens, write down what you tried in [tests.md](tests.md).

## What you are building

Beluga normally runs three _simulated_ sensor nodes (A, B, C) inside a reefer container. You replace
one or more of them with a real temperature probe on a Raspberry Pi. The server can't tell the
difference: it only checks that each reading is signed by the node's key and links to the node's
previous reading.

```
  DS18B20 probe(s)          Raspberry Pi 4                       Laptop (Windows)
 ┌──────────────┐  1-Wire  ┌────────────────────────────┐ Wi-Fi ┌───────────────────────┐
 │ in a cold box │ ───────▶ │ pnpm sim  (node software)  │ ────▶ │ pnpm dev  (Beluga app)│ ──▶ dashboard,
 └──────────────┘          │ reads probe, signs, chains, │ HTTP  │ checks signatures,    │     phone, insurer
                           │ countersigns, buffers       │       │ 2-of-3 agreement      │
                           └────────────────────────────┘       └───────────────────────┘
```

**What is real and what stays simulated on the Pi:** the temperature comes from the probes. The door
switch, tilt sensor, humidity and the reefer's GPS position stay simulated, because those parts were
cut on 8 Dec. Timestamps are _voyage time_ (the simulated 21-day voyage), not the wall clock, so the
demo can show three weeks in a few minutes. Signing, the hash chain, countersigning, the offline
outbox and the hourly satellite summary run exactly the same code for real and simulated nodes.

**One real probe is enough.** With one or two real probes, the simulated nodes _follow_ the first
real probe (each with its usual position offset: A is 0.3 °C colder, C 0.6 °C warmer). So all three
agree under the 2-of-3 rule, and when you warm the real probe the whole container warms up and a
real excursion appears. Set `HW_FOLLOW=0` to turn this off. With three real probes, nothing is
simulated except door, tilt and position.

## 1. Shopping list

Prices seen online on 9 Dec 2026. Shops change prices and stock daily, so call or check before you
travel. Borrow what you can: you may already have a Pi, an SD card and a phone charger.

| Part                                                                          | Qty     | Where in Sri Lanka                                                                                                                                                                                                                                                                                                                                                                                                 | Price (approx.)                    |
| ----------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| DS18B20 waterproof probe, 1 m cable                                           | 1 to 3  | [Tronic.lk](https://tronic.lk/product/ds18b20-waterproof-digital-temperature-sensor-probe-wit) (in stock), [Microchip.lk](https://microchip.lk/product/waterproof-temperature-probe-sensor-ds18b20/), [Alphatronic](https://alphatronic.lk/product/ds18b20-stainless-steel-temperature-sensor-probe/) (out of stock 9 Dec), [Duino.lk](https://www.duino.lk/product/digital-waterproof-temperature-probe-ds18b20/) | Rs 260 to 350 each                 |
| Raspberry Pi 4 Model B (2 GB is plenty)                                       | 1       | [LK-Tronics](https://lk-tronics.com/product/raspberry-pi-4-model-b-2gb/) (out of stock 9 Dec), 37left.lk, Tronic.lk                                                                                                                                                                                                                                                                                                | about Rs 22,600 to 23,600          |
| 4.7 kΩ resistor (one for all probes)                                          | 1       | Any electronics shop (Unity Plaza, Pettah) or the shops above; often included with the probe                                                                                                                                                                                                                                                                                                                       | under Rs 20                        |
| Female-to-female jumper wires, or a small breadboard and male-to-female wires | 5 to 10 | Same shops                                                                                                                                                                                                                                                                                                                                                                                                         | about Rs 200 to 400                |
| microSD card, 16 GB or more                                                   | 1       | Any phone or computer shop                                                                                                                                                                                                                                                                                                                                                                                         | about Rs 1,500 to 2,500 (estimate) |
| USB-C power supply, 5 V 3 A (an official Pi supply is safest)                 | 1       | Same shops; a good phone charger often works                                                                                                                                                                                                                                                                                                                                                                       | about Rs 2,500 to 4,000 (estimate) |
| Cold box: small cooler, ice, a packet of salt, freezer packs                  | 1       | Supermarket                                                                                                                                                                                                                                                                                                                                                                                                        | a few hundred rupees               |

You don't need: a screen, keyboard or mouse for the Pi (you set it up over Wi-Fi), a 4G dongle, a
Peltier case or a battery.

**Alternative to a Pi:** an ESP32 board works too, but someone has to port the signing code to C++
(about a day). See [Option 2](#option-2-esp32-node) at the end. Use the Pi if you can get one.

## 2. Wiring

All probes share three wires (the 1-Wire bus). The probe's wire colours are almost always red, black
and yellow. If yours has different colours, check the shop's description.

| Probe wire      | Goes to                                         | Pi physical pin |
| --------------- | ----------------------------------------------- | --------------- |
| Red (power)     | 3.3 V                                           | pin 1           |
| Black (ground)  | GND                                             | pin 6           |
| Yellow (data)   | GPIO4                                           | pin 7           |
| 4.7 kΩ resistor | between the data line (pin 7) and 3.3 V (pin 1) | pins 7 and 1    |

```
 Raspberry Pi 40-pin header (looking at the board, USB ports facing down, pin 1 top left)

        3.3V  (1) (2)  5V
       GPIO2  (3) (4)  5V
       GPIO3  (5) (6)  GND  ◀── black (all probes)
       GPIO4  (7) (8)  GPIO14
              ...

   red (all probes) ───────────┬──────────── pin 1  (3.3 V)
                               │
                            [4.7 kΩ]
                               │
   yellow (all probes) ────────┴──────────── pin 7  (GPIO4)

   black (all probes) ────────────────────── pin 6  (GND)
```

- Use **3.3 V, not 5 V**. 5 V on the data line can damage the Pi's GPIO.
- One resistor serves all probes. Without it the probes are not found, or read 85 °C.
- With a breadboard: put the three reds in one row, the three yellows in another, the three blacks
  in a third, then run one jumper from each row to the Pi.
- Wire it with the Pi switched off.
- Put a small label (A, B, C) on each probe with tape.

## 3. Set up the Pi (no screen needed)

1. On your laptop, install **Raspberry Pi Imager** from raspberrypi.com/software.
2. Put the microSD card in the laptop. In Imager choose: device _Raspberry Pi 4_, OS _Raspberry Pi
   OS Lite (64-bit)_, your card.
3. When Imager asks to customise settings, set:
   - hostname `beluga-pi`
   - a username and password (write them down)
   - your Wi-Fi name and password: use the **same network the laptop will use on demo day** (a phone
     hotspot is the safest choice, see section 9)
   - turn on **SSH** with password login
4. Write the card, put it in the Pi, connect power. Wait about 2 minutes.
5. From the laptop (PowerShell): `ssh <username>@beluga-pi.local`. If the name isn't found, look up
   the Pi's IP address in your router or hotspot's connected-devices list and use
   `ssh <username>@<ip>`.

**Turn on 1-Wire and check the probes:**

```bash
sudo raspi-config nonint do_onewire 0      # same as adding dtoverlay=w1-gpio to /boot/firmware/config.txt
sudo reboot
# log in again, then:
ls /sys/bus/w1/devices/                     # one 28-xxxxxxxxxxxx folder per probe
cat /sys/bus/w1/devices/28-*/temperature    # millidegrees: 28125 means 28.125 °C
```

**Find out which probe is which:** hold one probe in your hand for 20 seconds and run the `cat` line
again. The ID whose number rises is that probe. Write each ID next to its A/B/C label.

## 4. Install the node software on the Pi

```bash
sudo apt update && sudo apt install -y git curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs                   # Node.js 22
sudo corepack enable                         # gives you pnpm
git clone https://github.com/CoinCeylon/Beluga.git
cd Beluga
pnpm install --filter "@beluga/sim..."       # only the node software and what it needs, about 30 MB
node -v                                      # should print v22.x
```

If `pnpm install --filter` gives an error, a plain `pnpm install` also works. It takes longer (it
installs the whole app) but changes nothing else.

## 5. Get the laptop ready

1. Connect the laptop to the same Wi-Fi as the Pi.
2. Start the app as usual: `pnpm dev`. It already listens on the network, not only on localhost.
3. The first time, Windows asks whether Node.js may use the network: allow **Private networks**.
4. Find the laptop's IP address: `ipconfig` in PowerShell, under your Wi-Fi adapter, the _IPv4
   Address_ line (for example `192.168.43.120`).
5. Check from the Pi that it can reach the app:

```bash
curl http://<laptop-ip>:3000/api/sim/control      # prints a line of JSON such as {"scenario":"normal",...}
```

If that hangs, see Troubleshooting below before going on.

### Working apart: the Pi and the laptop in different places

The Pi doesn't need to be on the laptop's Wi-Fi. It only needs to reach the app over the internet,
and the laptop can give it a public HTTPS address with a Cloudflare tunnel:

1. **On the laptop** (the person running the app): `pnpm dev`, then in a second terminal
   `pnpm tunnel`. It prints an address like `https://quiet-river-1234.trycloudflare.com`. Send that
   address to the person with the Pi.
2. **On the Pi**, anywhere with internet: check the address works, then use it everywhere this guide
   says `http://<laptop-ip>:3000`:

```bash
curl https://quiet-river-1234.trycloudflare.com/api/sim/control
HW_NODES="A:ds18b20" INGEST_URL=https://quiet-river-1234.trycloudflare.com/api/ingest pnpm sim
```

3. Both of you can open the same address in a browser to watch the dashboard, and the laptop person
   clicks **Start a new voyage** as usual.

Good to know:

- The laptop has to stay on, with `pnpm dev` and `pnpm tunnel` running.
- The address changes every time `pnpm tunnel` restarts. Send the new one and restart the node on
  the Pi with it (or edit `INGEST_URL` in the service file).
- If the internet drops on either side, the Pi keeps its readings in its outbox and sends them all
  when the link is back, so nothing is lost.
- On demo day, put both machines on one phone hotspot and use the laptop's IP as in the rest of this
  guide. A local network is quicker and doesn't depend on the venue's internet.

## 6. Run the real node

**Run only one node program per container.** If `pnpm sim` is running on the laptop, stop it
(Ctrl+C) first. Two programs would fight over nodes A, B and C with different keys.

On the Pi, in the `Beluga` folder:

```bash
# One probe: node A is real, B and C are simulated and follow it.
HW_NODES="A:ds18b20" INGEST_URL=http://<laptop-ip>:3000/api/ingest pnpm sim

# Three probes, one per node (use the IDs you wrote down in section 3):
HW_NODES="A:28-0316a2791eff,B:28-0316a27a11ff,C:28-0316a27b22ff" INGEST_URL=http://<laptop-ip>:3000/api/ingest pnpm sim
```

The first lines should say:

```
node A: real sensor (first DS18B20)
simulated nodes follow the real probe (HW_FOLLOW=0 to turn off)
Beluga simulator: container MSKU1234567, 3 nodes, sending to http://<laptop-ip>:3000
```

Then one line per reading:
`#12 2026-12-01T12:00 Colombo → Arabian Sea  air A:-19.4 B:-19.1 C:-18.5 normal`.

**Then, in the app, click "Start a new voyage"** in the Demo control panel on the dashboard. This
clears the old simulated voyage, so the Pi's readings start from reading #1 and the evidence log
starts clean. (Without it, the Pi's first readings have the same numbers as old ones and are ignored
as duplicates.)

The Pi keeps its node keys in `packages/sim/data/keys-MSKU1234567.json`. They never leave the Pi;
only the public keys go to the app. Don't delete that folder between rehearsal and demo, or the app
logs that the nodes changed keys.

Other sensors work through a file: `HW_NODES="A:file:/run/temp.txt"`, where any other program writes
the temperature in °C as plain text.

## 7. Check it in the app

Open the dashboard on the laptop (`http://localhost:3000`) or, from a phone or another computer, on
the tunnel address (`pnpm tunnel`): fingerprints only work on `localhost` or over HTTPS, so
`http://<laptop-ip>:3000` can't sign you in. The app needs a sign-in: ask whoever runs it (the
operator) for an invite code, open `/signin?code=…` and set up your fingerprint. The node software
itself needs no account: readings are accepted because the node's key signs them.

- **Trusted temperature** shows the real probe's value within a couple of seconds, and the node
  cards show A (and B, C if real) with "sig ✓ · chain ✓".
- Hold the probe in your hand: within a few readings the temperature climbs, and once it passes −18
  °C the dashboard shows an "Above −18 °C" alert and the evidence log records the excursion.
- Put the probe back in the cold: the temperature falls and the excursion ends.
- Scan the QR code on the dashboard with a phone: the check page shows the latest signed reading.

The dashboard's speed slider sets how many voyage minutes each reading stands for (30 by default).
The probe itself is read every 2 seconds whatever the speed.

## 8. Run the tests and write down the results

With the app and the Pi's node running, on the laptop, with `BELUGA_OPERATOR_TOKEN` set to the value
in the app's `.env` (the tests change the demo, which only the operator may do):

```bash
pnpm field-tests --hardware T9      # asks you to unplug one probe, checks the other two carry on
pnpm field-tests T2 T3 T4 T5 T7 T8  # the rest, using the simulator's faults
```

What each test means and how to record results: [tests.md](tests.md). Paste the output into the
Results table there, with a photo of the setup.

## 9. Demo day

**Bring:** the Pi with its SD card and power supply, the probes (labelled), jumper wires and a spare
resistor, the cold box, a power strip, and a phone to use as a hotspot. Venue Wi-Fi often blocks
devices from talking to each other, so run the laptop and the Pi on your own phone's hotspot.

**The cold box:** the limit is −18 °C, and a home freezer often sits right at about −18 °C, so the
probe would hover at the limit. Aim for −20 °C or colder:

- a freezer on its coldest setting (check the probe's reading the night before), or
- a cooler with crushed ice and plenty of salt (roughly 1 part salt to 3 parts ice, stirred), which
  can get close to −20 °C; test it beforehand, since it warms within an hour or two.

If you can't get below about −19.5 °C reliably, use the real probe to show that the node reacts live
(warm it in your hand: the reading goes up), and leave the excursion story to the simulated failure
voyage.

**Before you go on stage (10 minutes):**

1. Laptop and Pi on the hotspot; `pnpm dev` on the laptop.
2. Laptop's `pnpm sim` stopped; the Pi's node running with `HW_NODES`.
3. Click **Start a new voyage**; check the dashboard shows the probe's temperature with "3 of 3
   nodes agree".
4. Probe in the cold box.

**On stage:** take the probe out and hold it. The temperature rises, the dashboard warns, then shows
the excursion. The insurer page names who had custody at the time.

**If anything goes wrong:** stop the Pi's node (Ctrl+C), run `pnpm sim` on the laptop, click **Start
a new voyage**. You're back on simulated nodes in under a minute.

## Run it automatically when the Pi starts (optional)

So you only have to plug the Pi in. Replace `<username>` and `<laptop-ip>`:

```bash
sudo tee /etc/systemd/system/beluga-node.service >/dev/null <<'EOF'
[Unit]
Description=Beluga sensor node
After=network-online.target
Wants=network-online.target

[Service]
User=<username>
WorkingDirectory=/home/<username>/Beluga/packages/sim
Environment=HW_NODES=A:ds18b20
Environment=INGEST_URL=http://<laptop-ip>:3000/api/ingest
ExecStart=/usr/bin/node --experimental-strip-types --no-warnings src/index.ts
Restart=always

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now beluga-node
journalctl -u beluga-node -f      # watch its output; Ctrl+C stops watching, not the node
```

The laptop's IP can change between networks. If it does, edit the file, then
`sudo systemctl daemon-reload && sudo systemctl restart beluga-node`.

## Troubleshooting

| What you see                                          | Likely cause                                                     | Fix                                                                                                                                                                                                                          |
| ----------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `28-` folder in `/sys/bus/w1/devices`              | 1-Wire not on, or wiring                                         | Run the `raspi-config` line and reboot; check yellow is on pin 7 and the resistor is between pins 7 and 1                                                                                                                    |
| Probe reads `85000` (85 °C)                           | Probe not getting enough power, or no pull-up resistor           | Check the red wire is on 3.3 V and the 4.7 kΩ resistor is in place; shorten long wires                                                                                                                                       |
| Only some probes appear                               | One probe's wire loose                                           | Re-seat the jumpers; test each probe alone                                                                                                                                                                                   |
| `node A: sensor not readable, skipping`               | The probe disappeared or its reading failed its checksum         | Check the wiring; the node stays silent until it reads again (that's the intended behaviour)                                                                                                                                 |
| `waiting for app: fetch failed`                       | Pi can't reach the laptop                                        | Same Wi-Fi? Right IP? Windows firewall allowed Node.js on Private networks? Try `curl http://<laptop-ip>:3000/api/sim/control` from the Pi. Working apart: is `pnpm tunnel` still running, and is it still the same address? |
| Nothing new appears on the dashboard                  | Readings ignored as duplicates of the old voyage                 | Click **Start a new voyage**                                                                                                                                                                                                 |
| Node A shows **outvoted**                             | `HW_FOLLOW=0` is set, or two real probes are in different places | Remove `HW_FOLLOW=0`, or put all probes in the same cold box                                                                                                                                                                 |
| Evidence log says a node "presented a new public key" | Node software ran from another folder or machine (new keys)      | Expected after switching laptop ↔ Pi; click **Start a new voyage** to start a clean record                                                                                                                                   |
| Readings come in bursts after a break                 | The node was offline and is catching up from its outbox          | Nothing to fix: no reading is lost                                                                                                                                                                                           |
| `ssh: Could not resolve hostname beluga-pi.local`     | Some hotspots don't support `.local` names                       | Use the Pi's IP from the hotspot's device list                                                                                                                                                                               |

Still stuck: copy the last 20 lines of the Pi's terminal and the dashboard's evidence log into the
team chat.

## Option 2: ESP32 node

Possible, but the signing has to be ported to C++. Budget about a day. Each reading must be
byte-for-byte identical to what `packages/core` signs:

1. **Body:** the reading object without `sig` (fields in `packages/core/src/reading.ts`:
   `v, container, node, seq, ts, t_air_c, t_probe_c, rh, case_c, door, tilt_deg, lat, lon, prev`).
2. **Canonical JSON:** keys sorted alphabetically, no spaces, numbers written the way JavaScript
   writes them (`-19.75`, not `-19.750`; `22`, not `22.0`). Round to 2 decimals first.
3. **Signature:** ed25519 over those bytes, as hex in `sig`. The rweather Arduino _Crypto_ library
   has Ed25519 and BLAKE2b.
4. **Hash chain:** `prev` = blake2b-256 hex of the previous reading's canonical body (first reading:
   64 zeros).
5. **Register** the public key once: `POST /api/nodes` with
   `{"container":"MSKU1234567","nodes":{"A":"<pubkey hex>"}}`.
6. **Send:** `POST /api/ingest` with `{"readings":[...],"attestations":[]}`, or publish to MQTT
   topic `cp/<container>/<node>/reading`.

7. **Hourly summary at sea (optional):** when the node has no link, send one signed summary per hour
   to `POST /api/satellite`: body `{v,c,t,n,lo,hi,avg,door,tilt,seq}` (see
   `packages/core/src/satellite.ts`), each node signs its canonical bytes, `sigs: [{n, s}]`. The
   server needs 2 valid node signatures. About 320 bytes with three signatures, small enough for an
   Iridium short-burst message.

Countersignatures (attestations) are optional per node; a node without them shows "0/2
countersigned" but still counts.

## Test vectors

[`docs/test-vectors.json`](test-vectors.json) has everything a port must reproduce byte for byte:
canonical JSON cases (key order, number format, unicode), two chained readings with their canonical
string, BLAKE2b-256 hash and Ed25519 signature, a countersignature, a satellite summary, and the
empty-input digests. The keys are the public RFC 8032 test keys, so you can check your Ed25519
library against the RFC first.

The core tests regenerate the vectors and fail if the file and the code disagree, so the file stays
correct: `pnpm --filter @beluga/core test`. After changing the reading format, run
`pnpm --filter @beluga/core vectors` and commit the new file.

## Tests

T1–T9 from the IoT guide, what each one checks and the results so far are in [tests.md](tests.md).
`pnpm field-tests` runs T2–T9 against a running app.
