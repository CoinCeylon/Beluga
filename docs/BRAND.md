# Beluga brand book

Beluga keeps a tamper-proof record of frozen seafood in reefer containers that the seller,
forwarder, buyer and insurer share and no single company can change. The brand comes from that
world: a harbour at night, the cold of the hold, and the hi-vis orange of a life ring or a safety
vest. It should feel like a tool on the quayside: calm, legible, secure, never flashy.

## The logo

![Beluga logo](brand/beluga-logo-on-ink.svg)

`beluga` in lowercase Fredoka SemiBold, where the **l rises into a beluga's tail fluke**, as if the
whale is diving. The rounded letters keep it friendly for the people who use it on the quayside; the
tail makes the name unmistakable. The tail is glacier blue, the rest is foam white.

| File                                                           | Use                                            |
| -------------------------------------------------------------- | ---------------------------------------------- |
| [`brand/beluga-logo.svg`](brand/beluga-logo.svg)               | On the dark app background (default)           |
| [`brand/beluga-logo-on-ink.svg`](brand/beluga-logo-on-ink.svg) | Slides, social posts (includes background)     |
| [`brand/beluga-logo-ink.svg`](brand/beluga-logo-ink.svg)       | On white: printed claim reports, letters       |
| [`brand/icon.svg`](brand/icon.svg)                             | App icon, favicon: the tail diving into a wave |

In the app, use the `<Wordmark />` component (`apps/web/src/components/Wordmark.tsx`;
`variant="ink"` on white). The letters are outlines, so the logo looks the same before the web fonts
load.

**Rules**

- Keep clear space around it equal to the height of the `e`.
- Smallest size: 24 px tall on screen, 8 mm in print. Below that, use the icon.
- Don't recolour, stretch, rotate, add a shadow or put it on a photo. Don't separate the tail from
  the word.
- The tail is always glacier blue (deep teal `#2a7f99` on white).
- Write the name as "Beluga" in sentences; the logo is lowercase.

## Colour

| Name    | Hex       | Role                                           |
| ------- | --------- | ---------------------------------------------- |
| Sea ink | `#0d1b26` | Background                                     |
| Deep    | `#0a1620` | Inputs, wells                                  |
| Hull    | `#13283a` | Panels                                         |
| Rope    | `#24405a` | Borders, dividers                              |
| Glacier | `#9adbea` | Brand, links, primary buttons, "cold and safe" |
| Hi-vis  | `#ff9f43` | Close to the limit, warnings                   |
| Alarm   | `#ff6b6b` | Over the limit, rejected                       |
| Signal  | `#46d3a0` | Done, agreed, verified                         |
| Foam    | `#ecf3f6` | Text                                           |

Colour always means something: glacier is cold and safe, orange is close to the limit, red is over
it, green is done. Never use orange or red for decoration.

## Type

- **Headings:** Barlow Semi Condensed 600/700. Close to the stencils on container doors.
- **Body:** Atkinson Hyperlegible Next. Drawn for low vision; every 1/l/I and 0/O is distinct, which
  matters for seal numbers and temperatures.
- **Proof details (hashes, ids):** Atkinson Hyperlegible Mono.
- Base size **17.85 px** (raised 5% on 14 Dec): people read this on a phone at the quayside.
- Numbers use tabular figures (`.num`) so temperatures don't jump as they change.

## Layout

- Desktop pages use up to 96 rem of width with 2 rem gutters, so a wide screen isn't mostly empty.
- A process is shown as a numbered stepper (1 Terms, 2 Payment, 3 Handovers, 4 Payout). Finished
  steps fold to one line; the current step stays open. Tools you use at any step (wallet, manual
  readings, logger file, record check) sit in a side column.
- Handovers are a timeline: one dot per handover, green when recorded on Cardano, orange when
  disputed.

## Voice

Plain words for people who ship fish, not people who write code. "Payment locked until delivery",
not "escrow UTxO created". Hashes and transaction ids stay behind **Show proof details**. Buttons
say what happens: "Sign terms", "Lock 50 test ADA until delivery".
