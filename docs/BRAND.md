# Beluga brand book

Beluga is a shared temperature record for frozen seafood in reefer containers. The brand comes from
that world: a harbour at night, the cold of the hold, and the hi-vis orange of a life ring or a
safety vest. It should feel like a tool on the quayside: calm, legible, trustworthy, never flashy.

## The wordmark

![Beluga wordmark](brand/beluga-wordmark-on-ink.svg)

`beluga` in lowercase Barlow Semi Condensed Bold, sitting on a **waterline ruler**. The ruler is a
thermometer scale laid flat; the **orange tick is the agreed temperature limit**, the one line the
cargo must stay on the right side of. The descender of the `g` dips below the waterline, like the
whale.

| File                                                                   | Use                                        |
| ---------------------------------------------------------------------- | ------------------------------------------ |
| [`brand/beluga-wordmark.svg`](brand/beluga-wordmark.svg)               | On the dark app background (default)       |
| [`brand/beluga-wordmark-on-ink.svg`](brand/beluga-wordmark-on-ink.svg) | Slides, social posts (includes background) |
| [`brand/beluga-wordmark-ink.svg`](brand/beluga-wordmark-ink.svg)       | On white: printed claim reports, letters   |
| [`brand/icon.svg`](brand/icon.svg)                                     | App icon, favicon, avatar                  |

In the app, use the `<Wordmark />` component (`apps/web/src/components/Wordmark.tsx`). The letters
are outlines, so the logo looks the same before the web fonts load.

**Rules**

- Keep clear space around it equal to the height of the `e`.
- Smallest size: 24 px tall on screen, 8 mm in print. Below that, use the icon.
- Don't recolour the letters, stretch them, add a shadow or put it on a photo.
- The orange tick is always the warning orange. It is the only orange in the logo.
- Write the name as "Beluga" in sentences; the wordmark is lowercase.

## Colour

| Name    | Hex       | Role                                           |
| ------- | --------- | ---------------------------------------------- |
| Sea ink | `#0d1b26` | Background                                     |
| Deep    | `#0a1620` | Inputs, wells                                  |
| Hull    | `#13283a` | Panels                                         |
| Rope    | `#24405a` | Borders, dividers, ruler                       |
| Glacier | `#9adbea` | Brand, links, primary buttons, "cold and safe" |
| Hi-vis  | `#ff9f43` | Close to the limit, warnings, the limit tick   |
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
