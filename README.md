# BotArena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Robert-Kung/makefun-botarena-20261223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Robert-Kung/makefun-botarena-20261223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bots duel over sealed-bid delivery orders. Watch a duel, replay it from its seed, rank the bots, and see what a new version of a bot changed, order by order. It runs in a desktop browser from static files: no build step, no library, no network request.

```
node serve.ts          # then open http://localhost:8080
```

Any static HTTP server pointed at `game/` works too. Opening `index.html` by double-click does not, because browsers do not load ES modules from `file:`.

## The rules it plays

- A duel is 30 orders. Each has a size of 1 to 5 units and a price ceiling of 8 to 28 points.
- Each bot starts with 24 units of capacity. An order costs its winner 3 points a unit.
- On every order both bots hand in one hidden whole-number bid, or pass. A bid is valid only if it is above cost, not above the ceiling, and the bot has the capacity left.
- The lowest valid bid wins and earns bid minus cost. **On equal bids Seat A wins.** With no valid bid the order goes to nobody.
- The same 30 orders are played twice with the seats swapped, each bot starting again with 24 units and a fresh instance. The higher total wins; equal totals draw.

## Screens

| Screen | What it does |
|---|---|
| Live Duel | Plays an order at a time: sealed bids, reveal, winner, capacity, score |
| Replay | Reopens a duel from its seed, charts the lead, marks the deciding order, shows the log hash |
| Leaderboard | Round robin of the four reference bots; any cell opens its replay |
| Compare | Two bot versions, same opponents and seeds: first divergence, orders that changed winner, and a ledger that adds up to the total |
| Developer | Bot interface, example bot, log export, import and check |

The address holds the duel, so it can be shared: `?view=replay&seed=1117&x=taktik@2&y=zufall@1&step=56`. Arrow keys step through a duel.

## Writing a bot

```js
import { createBotInterface } from '../../core/bot-interface.js';

export const HalfRoom = createBotInterface({
  id: 'half-room',
  name: 'Half Room',
  version: '1',
  create: () => ({
    decide({ size, ceiling, remainingCapacity }) {
      const cost = 3 * size;
      if (remainingCapacity < size || ceiling <= cost) return null; // pass
      return cost + Math.ceil((ceiling - cost) / 2);
    },
  }),
});
```

Put it in `game/games/delivery/bots.js` and list it in `ALL_BOTS` (to pick it) or `LEAGUE_BOTS` (to rank it). `decide` gets exactly those three fields. A bot that throws, or answers with anything but a whole number or `null`, loses that order and the log says why.

## Duel logs

A log holds the seed, both bots, all 30 orders, and for each leg every bid, reason, winner and balance. Its hash is the SHA-256 of the log as JSON with sorted keys; the screens show the first 12 digits. Importing a log checks three things: the hash matches the content, the seed and recorded bids give the same result under the rules, and the same bots bid the same again.

## Layout

```
game/core/             engine, bot interface, log import and export, leaderboard, version comparison; knows no game
game/games/delivery/   the delivery rules and the reference bots
game/ui/               state and events (app.js), screens (views.js), shared pieces (parts.js)
main.ts                checks the featured duel, then writes the make.fun dossier
serve.ts               small static server for local use
```

Another game plugs into `core/` by exporting the same object shape as `DELIVERY_GAME`. Logs record the actual actions, so they can still be checked against the rules when a player is not deterministic.

## Credits

MIT License, see `LICENSE`. `vendor/makefun-game.ts` and `serve.ts` come from the make.fun starter kit. No other third-party code.
