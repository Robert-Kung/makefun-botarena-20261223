// The developer's surface: wrap a bot, export a duel log, import one back.
import { LOG_FORMAT, canonicalStringify, verifyDuelLog } from './engine.js';

/** Checks a bot definition: `create()` returns a fresh `{ decide(observation) }` for each leg. */
export function createBotInterface({ id, name, version = '1', create, ...about }) {
  if (!id || !name || typeof create !== 'function') throw new TypeError('a bot needs id, name and create()');
  if (typeof create().decide !== 'function') throw new TypeError(`${name}: create() must return { decide(observation) }`);
  return Object.freeze({ ...about, id, name, version, create });
}

export function exportDuelLogJson(log) {
  return `${JSON.stringify(log, null, 1)}\n`;
}

/** Parses and audits an exported log. Throws on text that is not a duel log; reports tampering in `audit`. */
export function importDuelLogJson(text, game, bots) {
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('This is not valid JSON.'); }
  const problem = shapeProblem(log, game);
  if (problem) throw new Error(`This is not a ${game.name} duel log: ${problem}.`);
  return { log, audit: verifyDuelLog(game, log, bots) };
}

/** What stops a parsed value from being shown as a duel at all (a wrong bid is the audit's business, not this one's). */
function shapeProblem(log, game) {
  const isInt = Number.isInteger;
  const pair = (v, test) => Array.isArray(v) && v.length === 2 && v.every(test);
  if (log?.format !== LOG_FORMAT) return `format must be "${LOG_FORMAT}"`;
  if (log.game !== game.id) return `game must be "${game.id}"`;
  if (typeof log.seed !== 'string' || !/^[\w-]{1,12}$/.test(log.seed)) return 'seed must be 1 to 12 letters, digits, _ or -';
  if (typeof log.hash !== 'string' || !/^[0-9a-f]{64}$/.test(log.hash)) return 'hash must be 64 hex digits';
  if (!pair(log.bots, (b) => [b?.id, b?.name, b?.version].every((s) => typeof s === 'string' && s.length <= 24))) return 'bots must name two bots';
  if (!pair(log.totals, isInt)) return 'totals must be two whole numbers';
  if (!['x', 'y', 'draw'].includes(log.result)) return 'result must be x, y or draw';
  if (!Array.isArray(log.rounds) || log.rounds.length !== game.rounds || !log.rounds.every(game.isRound)) return `rounds must hold ${game.rounds} orders`;
  const isStep = (s) => pair(s?.actions, (a) => a === null || Number.isFinite(a) || typeof a === 'string')
    && pair(s.reasons, (r) => game.reasonCodes.includes(r)) && [null, 0, 1].includes(s.winner) && isInt(s.gain) && pair(s.after, game.isState);
  const isLeg = (leg) => pair(leg?.scores, isInt) && ['[0,1]', '[1,0]'].includes(canonicalStringify(leg.seating))
    && Array.isArray(leg.steps) && leg.steps.length === game.rounds && leg.steps.every(isStep);
  return pair(log.legs, isLeg) ? '' : `legs must be two legs of ${game.rounds} steps`;
}
