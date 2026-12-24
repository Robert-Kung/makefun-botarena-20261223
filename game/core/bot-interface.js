// The bot interface: decide({ size, ceiling, remainingCapacity }) -> whole-number bid, or null to pass.

/** Checks a bot definition: `create()` returns a fresh `{ decide(observation) }` for each leg. */
export function createBotInterface(bot) {
  const { id, name, version = '1', create, ...about } = bot;
  if (!id || !name || typeof create !== 'function') throw new TypeError('a bot needs id, name and create()');
  if (typeof create().decide !== 'function') throw new TypeError(`${name}: create() must return { decide(observation) }`);
  return Object.freeze({ ...about, id, name, version, create });
}
