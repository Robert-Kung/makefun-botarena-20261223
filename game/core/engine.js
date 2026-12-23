// Generic two-seat, two-leg duel engine. Knows no game: every rule comes from the `game` argument.
export function runDualLegDuel(game, botX, botY, seed) { return playDuel(game, [botX, botY], String(seed)); }
export function verifyDuelLog(game, log, bots = []) { return auditLog(game, log, bots); }
export function hashDuelLog(log) { const { hash, ...body } = log; return sha256Hex(canonicalStringify(body)); }
export function createSeededRng(seed) { return sfc32(...seedWords(String(seed))); }

export const LOG_FORMAT = 'botarena-duel-log/1';
/** Which contestant (0 = X, 1 = Y) sits in [Seat A, Seat B] on each leg: the second leg swaps them. */
export const LEG_SEATING = [[0, 1], [1, 0]];

/** JSON with sorted keys and no whitespace: one value, one spelling, one hash. */
export function canonicalStringify(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The short form of a log hash shown on screen. */
export const shortHash = (hash) => hash.slice(0, 12);

function playDuel(game, contestants, seed) {
  const rounds = game.createRounds(createSeededRng(seed));
  // A fresh instance per leg: nothing a bot remembers survives the seat swap.
  const actors = LEG_SEATING.map((seating) => {
    const seated = seating.map((c) => contestants[c].create());
    return (obs, seat) => askBot(seated[seat], obs);
  });
  return sealLog(game, contestants.map(({ id, name, version }) => ({ id, name, version })), seed, rounds, actors);
}

function sealLog(game, bots, seed, rounds, actors) {
  const legs = LEG_SEATING.map((seating, leg) => playLeg(game, rounds, seating, actors[leg]));
  const totals = [0, 1].map((c) => legs[0].scores[c] + legs[1].scores[c]);
  const result = totals[0] === totals[1] ? 'draw' : totals[0] > totals[1] ? 'x' : 'y';
  const log = { format: LOG_FORMAT, game: game.id, gameVersion: game.version, seed, bots, rounds, legs, totals, result };
  return { ...log, hash: hashDuelLog(log) };
}

function playLeg(game, rounds, seating, act) {
  const states = [game.initialState(), game.initialState()];
  const steps = rounds.map((round, index) => {
    // Both seats answer before either answer is resolved: the bids are sealed.
    const actions = [0, 1].map((seat) => act(Object.freeze(game.observe(round, states[seat])), seat, index));
    const { reasons, winner, gain } = game.resolve(round, actions, states);
    if (winner !== null) states[winner] = game.applyWin(round, states[winner], gain);
    return { actions, reasons, winner, gain, after: states.map((s) => ({ ...s })) };
  });
  const scores = [0, 0];
  seating.forEach((c, seat) => { scores[c] = states[seat].score; });
  return { seating: [...seating], steps, scores };
}

/** A bot's raw answer as the log keeps it: a finite number, null for a pass, or text naming what came back instead. */
function askBot(bot, obs) {
  let answer;
  try { answer = bot.decide(obs); } catch { return 'threw an error'; }
  if (answer === null || answer === undefined) return null;
  return typeof answer === 'number' && Number.isFinite(answer) ? answer : `returned ${typeof answer}`;
}

/**
 * Audits a log three ways: the hash still matches its content; the seed and the recorded actions, put through the
 * rules again, give the same log; and, where the bots are at hand, they answer the same way again.
 */
function auditLog(game, log, bots) {
  const checks = [];
  const check = (id, label, test) => {
    let detail;
    try { detail = test(); } catch (err) { detail = `unreadable log (${err.message})`; }
    checks.push({ id, label, ok: detail === '', detail });
  };
  check('hash', 'Hash matches the log', () => {
    const actual = hashDuelLog(log);
    return actual === log.hash ? '' : `log now hashes to ${shortHash(actual)}`;
  });
  check('rules', 'Orders and rules replay identically', () => {
    if (log.format !== LOG_FORMAT || log.game !== game.id || log.gameVersion !== game.version) return 'other format or game version';
    const rounds = game.createRounds(createSeededRng(log.seed));
    const recorded = log.legs.map((leg) => (obs, seat, index) => leg.steps[index].actions[seat]);
    return firstDifference(log, sealLog(game, log.bots, log.seed, rounds, recorded));
  });
  const contestants = (log?.bots ?? []).map((b) => bots.find((k) => k.id === b.id && k.version === b.version));
  if (contestants.length === 2 && contestants.every(Boolean)) {
    check('bots', 'Bots bid the same again', () => firstDifference(log, playDuel(game, contestants, log.seed)));
  }
  return { ok: checks.every((c) => c.ok), checks };
}

function firstDifference(log, replayed) {
  for (const [l, leg] of replayed.legs.entries()) {
    for (const [s, step] of leg.steps.entries()) {
      if (canonicalStringify(step) !== canonicalStringify(log.legs[l].steps[s])) return `leg ${l + 1}, order ${s + 1} differs`;
    }
  }
  const { hash: _a, ...a } = log;
  const { hash: _b, ...b } = replayed;
  return canonicalStringify(a) === canonicalStringify(b) ? '' : 'orders, names or totals differ';
}

// ---- seeded numbers (sfc32 seeded by FNV-1a) and SHA-256, integer-only so every engine agrees ----

function seedWords(text) {
  return [0, 1, 2, 3].map((salt) => {
    let h = 2166136261 ^ Math.imul(salt + 1, 0x9e3779b1);
    for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 16777619);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return (h ^ (h >>> 13)) >>> 0;
  });
}

function sfc32(a, b, c, d) {
  const next = () => {
    const t = (a + b + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = ((c << 21) | (c >>> 11)) + t | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) next();
  /** Whole number in [min, max]. */
  return { int: (min, max) => min + Math.floor((next() / 4294967296) * (max - min + 1)) };
}

const PRIMES = [];
for (let n = 2; PRIMES.length < 64; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
const fraction = (x) => Math.floor((x - Math.floor(x)) * 4294967296) | 0;
const ROUND_KEYS = PRIMES.map((p) => fraction(Math.cbrt(p)));
const INITIAL = PRIMES.slice(0, 8).map((p) => fraction(Math.sqrt(p)));
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

/** SHA-256 in plain JS: crypto.subtle is asynchronous and missing on plain-http origins. */
export function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const padded = new Uint8Array(((data.length + 72) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(data.length / 0x20000000));
  view.setUint32(padded.length - 4, data.length << 3);
  const state = [...INITIAL];
  const w = new Int32Array(64);
  for (let at = 0; at < padded.length; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) { w[i] = view.getInt32(at + i * 4); continue; }
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + ROUND_KEYS[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { state[i] = (state[i] + v) | 0; });
  }
  return state.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
