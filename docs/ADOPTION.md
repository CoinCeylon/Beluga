# Beluga adoption brief

## The problem

Sri Lankan seafood exporters ship frozen tuna and prawns to the EU in reefer containers. When a
buyer in Rotterdam says the fish arrived thawed, there is no evidence both sides trust. Reefer logs
belong to the shipping line, data loggers can be moved or swapped, and the dispute ends in a
discount, a rejected container or an insurance claim that takes months. The seller carries the risk
and waits for payment.

Reefers already have alarms and logs, and they work. What's missing is a record the other companies
accept and a payment that follows it. Beluga is an improvement to that part of the process, built to
sit on top of the reefer systems and loggers exporters already use
([INTEGRATION.md](INTEGRATION.md)).

## Who uses it and why

| Party                                       | What they get                                                                                    | Role                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------- |
| Exporter (seller)                           | Faster, dispute-free payment; proof that protects them when the cold chain failed after handover | **Pays**             |
| EU importer (buyer)                         | Pays only for what arrived in spec, refund by agreed band without arguing                        | **Asks for it**      |
| Freight forwarder                           | Clear proof of what state the cargo was in when they received and passed it on                   | Confirms handovers   |
| Cargo insurer                               | Read-only, tamper-evident evidence; faster claims                                                | Accelerates adoption |
| Seafood Exporters' Association of Sri Lanka | A shared standard members can show EU buyers                                                     | Channel              |

The buyer's demand moves the exporter; the association moves many exporters at once.

## Business model (assumptions to validate)

- Per-container fee paid by the exporter, priced well below one disputed discount.
- Node hire per voyage (three reusable nodes returned with the empty container), or bundled with the
  forwarder's reefer service.
- Insurer partnership: lower premium or faster claims for shipments with Beluga evidence.

## What works in Sri Lanka today, and what does not

- **Crypto payments are not legal tender in Sri Lanka.** In production the Cardano escrow acts as a
  settlement instruction that a bank or escrow agent carries out in LKR or EUR; the hackathon demo
  uses test ADA on Preprod.
- **No signal at sea.** Nodes buffer readings and sync at port; a satellite modem can send an hourly
  summary.
- **Hardware is simulated in this build.** The production design is three self-contained nodes per
  container; we show the full software path with simulated nodes.
- **Passkeys** run on any recent Android or iPhone through the browser, with no app to install.

## Beyond seafood

The same evidence flow fits any temperature-sensitive cargo: vaccines and medicines, cut flowers,
fresh fruit and dairy.
