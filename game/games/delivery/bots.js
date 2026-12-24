// Reference bots. Each answers decide({ size, ceiling, remainingCapacity }) with a whole bid, or null to pass.
import { createBotInterface } from '../../core/bot-interface.js';

/** Turns a pricing rule into a bot: `price(room, order)` picks the profit to ask for, out of `room` = ceiling - cost. */
const pricingBot = (about, price) => createBotInterface({
  ...about,
  create: () => ({
    decide({ size, ceiling, remainingCapacity }) {
      const cost = 3 * size;
      const room = ceiling - cost;
      if (room < 1 || remainingCapacity < size) return null;
      const profit = price(room, { size, ceiling, remainingCapacity });
      return profit === null ? null : cost + Math.max(1, Math.min(room, Math.floor(profit)));
    },
  }),
});

export const Sprint = pricingBot(
  { id: 'sprint', name: 'Sprint', style: 'Cheap and fast: takes 40% of the room on nearly every order.' },
  (room, { size }) => (room * 2 >= size * 3 ? (room * 2) / 5 : null),
);

export const Marge = pricingBot(
  { id: 'marge', name: 'Marge', style: 'High margin: waits for 3+ profit a unit, then bids just under the ceiling.' },
  (room, { size }) => (room >= size * 3 ? room - 1 : null),
);

export const TaktikV1 = pricingBot(
  { id: 'taktik', name: 'Taktik', version: '1', style: 'Adapts to load: asks 2 profit a unit when empty, 1 when nearly full.' },
  (room, { size, remainingCapacity }) => (room * 24 >= size * (24 + remainingCapacity) ? (room * 3) / 5 : null),
);

export const TaktikV2 = pricingBot(
  { id: 'taktik', name: 'Taktik', version: '2', style: 'Adapts to load: asks 3 profit a unit when empty, 1 when nearly full.' },
  (room, { size, remainingCapacity }) => (room * 12 >= size * (12 + remainingCapacity) ? (room * 2) / 3 : null),
);

export const ZufallFix = pricingBot(
  { id: 'zufall', name: 'Zufall-fix', style: 'Fixed chance: a hash of the three fields picks the bid, so it never changes.' },
  (room, { size, ceiling, remainingCapacity }) => {
    let h = Math.imul(size * 31 + ceiling, 0x9e3779b1) ^ Math.imul(remainingCapacity + 7, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = (h ^ (h >>> 13)) >>> 0;
    return h % 5 === 0 ? null : 1 + ((h >>> 8) % room);
  },
);

/** The leaderboard's field. */
export const LEAGUE_BOTS = [Sprint, Marge, TaktikV2, ZufallFix];
/** Everything a duel or a version comparison can pick from. */
export const ALL_BOTS = [Sprint, Marge, TaktikV2, TaktikV1, ZufallFix];
