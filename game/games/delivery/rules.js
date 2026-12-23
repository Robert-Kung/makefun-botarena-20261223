// Sealed-bid delivery: 30 orders, 24 capacity units a leg, lowest valid bid wins, Seat A wins ties.
export const DELIVERY_RULES = { orders: 30, capacity: 24, unitCost: 3, size: [1, 5], ceiling: [8, 28], tieBreak: 'Seat A priority' };
export function resolveOrder(order, bids, seats) { return settle(order, bids, seats); }
export function explainOrderOutcome(order, step, names) { return narrate(order, step, names); }
export function generateOrders(rng) {
  return Array.from({ length: DELIVERY_RULES.orders }, () => ({ size: rng.int(...DELIVERY_RULES.size), ceiling: rng.int(...DELIVERY_RULES.ceiling) }));
}

export const orderCost = (order) => DELIVERY_RULES.unitCost * order.size;
/** No whole bid is both above cost and within the ceiling. */
export const isUnservable = (order) => order.ceiling <= orderCost(order);

export const REASON_LABELS = {
  WON: 'Won the order',
  OUTBID: 'Valid, but outbid',
  TIE_SEAT: 'Tied, lost on seat priority',
  PASS: 'Passed',
  OVER_CAP: 'Rejected: above the ceiling',
  NOT_ABOVE_COST: 'Rejected: not above cost',
  NO_CAPACITY: 'Rejected: not enough capacity',
  NOT_INTEGER: 'Rejected: not a whole number',
  UNSERVABLE: 'No valid bid exists',
};

/** Why a bid cannot stand, or null when it is valid. */
export function rejectReason(order, bid, remainingCapacity) {
  if (isUnservable(order)) return 'UNSERVABLE';
  if (bid === null) return 'PASS';
  if (!Number.isInteger(bid)) return 'NOT_INTEGER';
  if (bid <= orderCost(order)) return 'NOT_ABOVE_COST';
  if (bid > order.ceiling) return 'OVER_CAP';
  if (remainingCapacity < order.size) return 'NO_CAPACITY';
  return null;
}

const within = (n, [min, max]) => Number.isInteger(n) && n >= min && n <= max;

function settle(order, bids, seats) {
  const rejected = bids.map((bid, seat) => rejectReason(order, bid, seats[seat].capacity));
  const valid = [0, 1].filter((seat) => rejected[seat] === null);
  if (valid.length === 0) return { reasons: rejected, winner: null, gain: 0 };
  // Seat A is index 0, so on equal bids it wins.
  const winner = valid.length === 1 ? valid[0] : bids[1] < bids[0] ? 1 : 0;
  const tied = valid.length === 2 && bids[0] === bids[1];
  const reasons = rejected.map((reason, seat) => reason ?? (seat === winner ? 'WON' : tied ? 'TIE_SEAT' : 'OUTBID'));
  return { reasons, winner, gain: bids[winner] - orderCost(order) };
}

/** One plain sentence for what happened on an order. `names` are the bots in [Seat A, Seat B]. */
function narrate(order, { actions, reasons, winner, gain }, names) {
  const cost = orderCost(order);
  if (reasons.includes('UNSERVABLE')) return `Cost ${cost} already reaches the ceiling of ${order.ceiling}, so no valid bid exists. Nobody gets it.`;
  const why = (seat) => ({
    PASS: `${names[seat]} passed`,
    OVER_CAP: `${names[seat]} bid ${actions[seat]}, above the ceiling of ${order.ceiling}`,
    NOT_ABOVE_COST: `${names[seat]} bid ${actions[seat]}, not above the cost of ${cost}`,
    NO_CAPACITY: `${names[seat]} bid ${actions[seat]} without the ${order.size} units free`,
    NOT_INTEGER: `${names[seat]} did not hand in a whole number`,
  })[reasons[seat]];
  if (winner === null) return `${why(0)}; ${why(1)}. Nobody gets it.`;
  const loser = 1 - winner;
  // Non-breaking spaces (\u00a0) keep the sum on one line.
  const profit = `earns ${actions[winner]}\u00a0−\u00a0${cost}\u00a0=\u00a0${gain}`;
  if (reasons[loser] === 'TIE_SEAT') return `Both bid ${actions[winner]}. Seat A has priority, so ${names[winner]} wins and ${profit}.`;
  if (reasons[loser] === 'OUTBID') return `${names[winner]} bid ${actions[winner]}, under ${names[loser]}'s ${actions[loser]}, and ${profit}.`;
  return `${why(loser)}, so ${names[winner]} wins and ${profit}.`;
}

/** The rules in the shape the core engine runs. */
export const DELIVERY_GAME = {
  id: 'delivery',
  name: 'Delivery',
  version: '1',
  rounds: DELIVERY_RULES.orders,
  reasonCodes: Object.keys(REASON_LABELS),
  createRounds: generateOrders,
  initialState: () => ({ capacity: DELIVERY_RULES.capacity, score: 0 }),
  /** Exactly three fields: no seed, order number, seat or rival. */
  observe: (order, seat) => ({ size: order.size, ceiling: order.ceiling, remainingCapacity: seat.capacity }),
  resolve: resolveOrder,
  applyWin: (order, seat, gain) => ({ capacity: seat.capacity - order.size, score: seat.score + gain }),
  isRound: (o) => within(o?.size, DELIVERY_RULES.size) && within(o?.ceiling, DELIVERY_RULES.ceiling),
  isState: (s) => Number.isInteger(s?.capacity) && Number.isInteger(s?.score),
};
