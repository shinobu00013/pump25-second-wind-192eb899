# pump25-second-wind-192eb899

[![make.fun · u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899](https://make.fun/badge/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899.svg)](https://make.fun/bounty/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899)
[![rank](https://make.fun/badge/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899/shinobu00013/pump25-second-wind-192eb899/rank.svg)](https://make.fun/bounty/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899)
[![reward](https://make.fun/badge/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899/shinobu00013/pump25-second-wind-192eb899/reward.svg)](https://make.fun/bounty/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899)

A paper-trading bot for the [Pump.fun 6H Paper Sprint (Dec 25)](https://make.fun/bounty/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899) bounty on make.fun.

## Strategy

Most pump.fun coins die young, and chasing early momentum means paying
curve fees to buy other people's exits. This bot instead waits for a coin
to prove durable demand: only once a bonding curve already holds roughly
56–78 SOL of real reserves — most of the way to graduation, with broad
recent buying — does it board, with a modest 0.15 SOL ticket. It takes a
quick +12% profit, cuts at −6%, trails a winner that has run +10%, and
steps off after a short holding window or when sell flow takes over.

A second, tiny-ticket tier (0.02 SOL, curves at 35–56 SOL reserves, late
in the window only) keeps the distinct-coin count comfortably above the
guardrail minimum without disturbing the core trades.

## Layout

- `main.ts` — the strategy (entrypoint, Node 22, no dependencies)
- `vendor/makefun-bot.ts` — the make.fun replay SDK shim
- `LICENSE` — MIT

## License

MIT
