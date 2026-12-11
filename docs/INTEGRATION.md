# Working with the reefer systems you already have

Modern reefer containers already watch their own temperature. The refrigeration unit's controller
logs supply and return air, raises alarms, and on many fleets a telematics modem sends all of that
to the shipping line's platform. Exporters often add a USB data logger as well.

Beluga does not replace any of this. Those systems tell the people running the ship that something
is wrong. They don't give the seller, the buyer, the forwarder and the insurer one record they all
accept, and they don't move money. Beluga adds three things on top:

1. **A shared record.** Three sensors inside the cargo sign every reading and check each other, so
   no single party (including Beluga) can change the history.
2. **Signed handovers.** Each company confirms each handover with its own fingerprint, and the
   report is recorded on Cardano.
3. **Payment by the agreed terms.** The buyer's payment is held in a Cardano escrow and released by
   the terms everyone signed, based on the sensors' signed summary.

The reefer's own data then becomes a **second witness**: shown next to the three sensors, kept in
the evidence file, and compared with them. It never votes with the sensors, because Beluga can't
check who produced it.

## The witness ladder: which record decides the payout

A shipment without Beluga's sensors can still be settled. When the seller proposes terms, they pick
the record that decides the payout:

| Level | Record                                                        | You trust                              |
| ----- | ------------------------------------------------------------- | -------------------------------------- |
| 0     | Manual readings from the reefer display, countersigned        | the crew and the countersigning company |
| 1     | USB data logger file, hashed on upload                        | whoever handled the logger             |
| 2     | The reefer unit's telematics (section 1 below)                | the carrier's platform                 |
| 3     | Beluga's three signed sensors, 2 of 3 agreeing                | no single party                        |

At levels 0 to 2 the three keys written into the escrow are Beluga's integration bridge, the
forwarder and the buyer. When the voyage closes, the bridge signs the summary it computed from the
agreed record, and the forwarder or the buyer checks it and confirms with a fingerprint. The Aiken
escrow is unchanged: it accepts any 2 distinct keys from the terms. The evidence file lets anyone
recompute that summary from the record (`pnpm verify-evidence`). In this demo Beluga holds the three
keys; in production the bridge key lives in the carrier's gateway and each company signs in its own
wallet.

## 1. The reefer unit's own telematics

Send the reefer's readings to Beluga from whatever already collects them: the carrier's platform, a
fleet telematics service, or a small bridge script that polls their API.

```
POST /api/integrations/reefer
x-beluga-key: <BELUGA_REEFER_KEY>
content-type: application/json

{
  "container": "MSKU1234567",
  "source": "carrier-telematics",
  "points": [
    { "ts": "2026-12-03T14:00:00Z", "supplyC": -23.6, "returnC": -21.9, "setpointC": -22,
      "alarms": [], "lat": 12.81, "lon": 46.12 }
  ]
}
```

- `container` is the ISO 6346 container number.
- Each point needs `ts` and at least one of `supplyC` or `returnC`. `setpointC`, `alarms`, `lat` and
  `lon` are optional.
- Up to 5,000 points per call. Sending the same point twice is harmless: it's ignored.
- The key goes in `.env` as `BELUGA_REEFER_KEY`. With no key set, the endpoint refuses everything.

What Beluga does with it:

| Reefer data                                                     | What happens                                                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| A new alarm (for example `HIGH TEMP`, `COMPRESSOR FAULT`)       | "The reefer unit raised an alarm" goes in the event log, and again when it clears                                  |
| Return air more than 3 °C away from the sensors' agreed reading | "The reefer unit reads X but the sensors agree on Y. One of them needs checking." (at most once every 6 hours)     |
| Every point                                                     | Shown as "The reefer unit's own system" under the sensors, and included in the evidence file under `secondWitness` |

**Mapping your platform's fields.** Most reefer controllers and telematics platforms report the same
few values under different names. Map them like this:

| Beluga field | Usually called                             |
| ------------ | ------------------------------------------ |
| `supplyC`    | supply air temperature, SAT, discharge air |
| `returnC`    | return air temperature, RAT                |
| `setpointC`  | setpoint, set temperature                  |
| `alarms`     | active alarm codes or alarm text           |
| `lat`, `lon` | GPS position                               |

Access to carrier and telematics APIs depends on your contract with the shipping line or the
telematics provider. We haven't connected to a live carrier platform yet; the simulator plays a
reefer feed in the demo (set `BELUGA_REEFER_KEY` and run `pnpm sim`).

## 2. USB data logger files

If a logger travelled with the cargo, any company in the shipment (not the insurer) can add its
export on the Shipment page under **Add a data logger file**, or by script:

```
curl -X POST "https://<your-site>/api/integrations/logger?container=MSKU1234567&name=logger.csv" \
  -H "content-type: text/csv" --cookie "beluga_session=..." --data-binary @logger.csv
```

The file needs one reading per line, time first, then temperature in °C. Header lines are skipped,
and commas, semicolons or tabs all work:

```
Time,Temp (C)
2026-12-01T06:00Z,-21.8
2026-12-01T06:30Z,-21.7
```

Beluga records who added the file and a fingerprint (SHA-256) of the exact file, so anyone holding
the original can show it wasn't changed afterwards.

## 3. Payment from your own wallet

Each company can link its own Cardano wallet (Lace, Eternl or any CIP-30 wallet) on the Shipment
page before the terms are agreed. The wallet signs a one-time message to prove it belongs to the
company. The terms then name that wallet: the buyer pays from it and approves the release in it, and
the seller is paid to it. Without a linked wallet, the demo wallet Beluga holds for each company
signs instead. In this build that is test ADA on the Preprod network.

In production in Sri Lanka, where crypto is not legal tender, the same signed settlement would go to
a bank or escrow agent as an instruction to pay in LKR or EUR.

## What a real deployment would add

- One key per gateway and per carrier, with rotation, instead of a single shared key.
- Signed telemetry where the platform supports it, so the second witness can be checked too.
- Ready-made bridges for the platforms our first customers use, built with them.
