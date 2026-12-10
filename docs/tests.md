# Node tests (T1–T9)

The tests from the IoT guide, adapted to the build we actually ship: simulated nodes by default,
real DS18B20 probes on a Raspberry Pi if they arrive in time (see
[HARDWARE-NODE.md](HARDWARE-NODE.md)).

## How to run

```bash
pnpm dev                 # terminal 1: the app on :3000
pnpm sim                 # terminal 2: three nodes (simulated, or HW_NODES=... for real probes)
# terminal 3, with BELUGA_OPERATOR_TOKEN set to the app's value (the tests change the demo, which only the operator may do)
pnpm field-tests         # runs T2–T9 and prints PASS/FAIL
pnpm field-tests T5 T9   # just some
pnpm field-tests --hardware   # with real probes: asks you to warm or unplug a probe at the right moment
```

`BELUGA_URL` and `CONTAINER_ID` point it elsewhere (for example the Pi's app over the network). The
script puts the sim back to normal after each test. T6 needs a person to stop and restart the node,
so it runs only in an interactive terminal.

## What each test checks

| Test             | Pass when                                                    | How the script checks it                                                                              | Hardware                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1 Cold survival | Case electronics stay above 5 °C for 2 h in the freezer      | Not scripted: the Peltier case was cut                                                                | Physical only, skipped                                                                                                                                                                |
| T2 Agreement     | One sensor reading wrong raises a "sensor disagreement"      | Sim fault "tamper" (node C reads off), waits for the event                                            | With one probe the simulated nodes follow it, so it can't disagree: run T2 in software. With two or three probes in the same cold box, warm the second one in your hand, within 3 min |
| T3 Door          | Opening the door logs a door event                           | Sim scenario "door open", waits for the event                                                         | Door switch stays simulated on the Pi                                                                                                                                                 |
| T4 Tamper        | Tilting a node more than 30° raises a tilt alert             | Sim tilts node C 35–45° when tampering starts; checks the reading and the alert                       | Tilt stays simulated on the Pi (no accelerometer)                                                                                                                                     |
| T5 Offline       | No link for a while, then every reading arrives with no gap  | Link off 10 s (about 2.5 voyage hours), back on; no hole in the trusted series, no chain break        | Pull the Pi's network cable for 30 min instead                                                                                                                                        |
| T6 Power cut     | After a restart the chain continues with no break            | Asks you to stop and restart the node; checks for no chain break and reports any gap event            | Pull the Pi's power for 1 min: the chain continues. Readings carry voyage time, so no gap is logged; a gap event appears when one node goes quiet while the others keep running (T9)  |
| T7 Signature     | A reading edited after signing is rejected                   | Sends an honest and an edited reading to a scratch container; the edited one is flagged and excluded  | Same on any node                                                                                                                                                                      |
| T8 QR            | The check page shows the right node and a fresh reading      | Opens `/verify` for the latest reading like a phone scan; signature valid, at most 2 intervals behind | Scan the dashboard QR with a phone too                                                                                                                                                |
| T9 Peer failure  | With one node down, the other two still give a trusted value | Sim fault "dead" (node C), waits for the silent-node alert; latest point trusted by A and B           | Unplug one probe                                                                                                                                                                      |

Not tested because it was cut on 8 Dec: hotspot takeover between Pis (no Pi mesh; the server submits
to Cardano and Midnight).

## Results

| Date       | Setup                                            | Tests                | Result      | Notes                                                                                                                             |
| ---------- | ------------------------------------------------ | -------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 9 Dec 2026 | Cloud build box, simulated nodes, sim tick 0.4 s | T2 T3 T4 T5 T7 T8 T9 | 7 of 7 pass | T6 by hand: sim stopped and restarted, readings 441→479 with no chain break. Killing node C and bringing it back logs a gap event |
|            | Laptop, simulated nodes                          | T2–T9                |             | Fill in after the dress rehearsal                                                                                                 |
|            | Pi 4 + DS18B20 (`--hardware`)                    | T2 T5 T6 T9          |             | Only if B's probes arrive by Thu 10 Dec night                                                                                     |

Log from 9 Dec:

```
T2 Agreement: one sensor reading wrong raises a disagreement
   PASS  after 1 s: Node C disagrees with the other two. Its readings are excluded from the trusted value (2-of-3).
T3 Door: opening the door logs a door event
   PASS  door event after 1 s
T4 Tamper: tilting a node more than 30° raises a tilt alert
   PASS  after 1 s: Node C tilted 37°
T5 Offline: no link for a while, then every reading arrives with no gap
   PASS  link off 10 s; readings 279→307 all arrived, no hole, no chain break
T7 Signature: an edited reading is rejected by the server
   PASS  honest reading accepted, edited reading flagged and excluded (container TEST1581459)
T8 QR: the check page shows the right node and a fresh reading
   PASS  node C reading #318 verifies, 1 interval(s) behind live
T9 Peer failure: with one node down the other two still give a trusted value
   PASS  node down, trusted value still from nodes A and B
```
