// Shared pieces of the screens: bot identity, order arithmetic for display, timeline, lead chart.
export function renderLeadChart(log, cursor, decisive) { return leadChart(log, cursor, decisive); }
export function renderTimeline(log, cursor, decisive, revealed = true) { return timeline(log, cursor, decisive, revealed); }

export const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---- bots: one fixed colour and one badge shape each, so identity never rests on colour alone ----

const LOOKS = {
  'sprint@1': { tone: 'sprint', shape: '<path d="M8 7l9 9-9 9M17 7l9 9-9 9"/>' },
  'marge@1': { tone: 'marge', shape: '<path d="M16 5l11 11-11 11L5 16z"/><path d="M16 12v8"/>' },
  'taktik@2': { tone: 'taktik', shape: '<path d="M16 5v22M5 16h22"/><circle cx="16" cy="16" r="7"/>' },
  'taktik@1': { tone: 'taktik1', shape: '<circle cx="16" cy="16" r="7"/><path d="M5 16h4M23 16h4"/>' },
  'zufall@1': { tone: 'zufall', shape: '<rect x="6" y="6" width="20" height="20" rx="3"/><path d="M12 12h.1M20 20h.1M20 12h.1M12 20h.1"/>' },
};
const UNKNOWN = { tone: 'guest', shape: '<circle cx="16" cy="16" r="10"/>' };

export const botKey = (bot) => `${bot.id}@${bot.version}`;
export const botTone = (bot) => (LOOKS[botKey(bot)] ?? UNKNOWN).tone;
export const botLabel = (bot) => (bot.id === 'taktik' ? `${bot.name} v${bot.version}` : bot.name);
export const badge = (bot) => `<svg class="badge tone-${botTone(bot)}" viewBox="0 0 32 32" aria-hidden="true">${(LOOKS[botKey(bot)] ?? UNKNOWN).shape}</svg>`;

/** Both contestants' names, told apart when a bot plays itself. */
export function duelNames(log) {
  const names = log.bots.map(botLabel);
  return names[0] === names[1] ? names.map((n, i) => `${n} #${i + 1}`) : names;
}

// ---- reading a log ----

/** Step 0..59 of a log: which leg, which order, who sat where. */
export function stepAt(log, cursor) {
  const leg = Math.floor(cursor / log.rounds.length);
  const index = cursor % log.rounds.length;
  const { seating, steps } = log.legs[leg];
  return { leg, index, seating, step: steps[index], order: log.rounds[index] };
}

/** Contestant (0 or 1) who won a step, or null. */
export const stepWinner = ({ seating, step }) => (step.winner === null ? null : seating[step.winner]);

/** Lead of the first bot after 0..60 steps. */
export function leadCurve(log) {
  const curve = [0];
  for (let i = 0; i < log.rounds.length * 2; i++) {
    const at = stepAt(log, i);
    const who = stepWinner(at);
    curve.push(curve[i] + (who === null ? 0 : who === 0 ? at.step.gain : -at.step.gain));
  }
  return curve;
}

/** The step after which the winner is ahead for good, or null in a draw. */
export function decisiveStep(log) {
  const curve = leadCurve(log);
  const sign = Math.sign(curve.at(-1));
  if (sign === 0) return null;
  let step = curve.length - 1;
  while (Math.sign(curve[step - 1]) === sign) step--;
  return step - 1;
}

export function seatEffect(log) {
  const ties = log.legs.reduce((n, leg) => n + leg.steps.filter((s) => s.reasons.includes('TIE_SEAT')).length, 0);
  const margins = log.legs.map((leg) => leg.scores[0] - leg.scores[1]);
  return { ties, shift: Math.abs(margins[0] - margins[1]) };
}

// ---- timeline and chart ----

function timeline(log, cursor, decisive, revealed) {
  const names = duelNames(log);
  const { leg } = stepAt(log, cursor);
  const cells = log.rounds.map((_, index) => {
    const at = leg * log.rounds.length + index;
    const who = stepWinner(stepAt(log, at));
    const future = at > cursor || (at === cursor && !revealed);
    const tone = future ? 'future' : who === null ? 'nobody' : `tone-${botTone(log.bots[who])}`;
    const says = future ? 'not played yet' : who === null ? 'nobody' : names[who];
    return `<button class="cell ${tone}${at === cursor ? ' now' : ''}${at === decisive && !future ? ' decisive' : ''}" id="cell-${index}" data-act="seek" data-step="${at}" aria-label="Order ${index + 1}: ${esc(says)}" title="Order ${index + 1}: ${esc(says)}">${index + 1}</button>`;
  });
  return `<div class="timeline">${cells.join('')}</div>`;
}

const CHART = { width: 800, height: 284, left: 46, right: 12, top: 14, bottom: 26 };

function leadChart(log, cursor, decisive) {
  const { width, height, left, right, top, bottom } = CHART;
  const curve = leadCurve(log);
  const names = duelNames(log).map(esc);
  const last = curve.length - 1;
  const tick = [5, 10, 20, 50, 100, 200].find((t) => t * 3 >= Math.max(...curve.map(Math.abs))) ?? 500;
  const reach = Math.max(tick, ...curve.map(Math.abs)) * 1.12;
  const x = (i) => left + (i / last) * (width - left - right);
  const y = (v) => top + (1 - (v + reach) / (2 * reach)) * (height - top - bottom);
  let line = `M${x(0)} ${y(0)}`;
  for (let i = 1; i <= last; i++) line += `H${x(i).toFixed(1)}V${y(curve[i]).toFixed(1)}`;
  const area = `${line}V${y(0)}H${x(0)}Z`;
  const ticks = [];
  for (let v = -3 * tick; v <= 3 * tick; v += tick) if (Math.abs(v) <= reach) ticks.push(v);
  const grid = ticks.map((v) => `<line class="${v ? 'grid' : 'zero'}" x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${signed(v)}</text>`).join('');
  const half = x(last / 2);
  const at = cursor + 1;
  const flagLeft = decisive !== null && x(decisive + 1) > width / 2;
  // The label goes to the half of the chart the line has mostly stayed out of.
  const around = decisive === null ? 0 : curve.slice(Math.max(0, decisive - 14), decisive + 1).reduce((t, v) => t + v, 0);
  const flag = decisive === null ? '' : `<g class="flag"><line x1="${x(decisive + 1)}" x2="${x(decisive + 1)}" y1="${top}" y2="${height - bottom}"/>
    <text x="${x(decisive + 1) + (flagLeft ? -12 : 12)}" y="${around > 0 ? height - bottom - 14 : top + 26}" text-anchor="${flagLeft ? 'end' : 'start'}">Deciding order ${(decisive % (last / 2)) + 1}${stepAt(log, decisive).step.reasons.includes('TIE_SEAT') ? ': a tie' : ''}</text></g>`;
  const flagX = decisive === null ? -1 : x(decisive + 1);
  const flagSpan = flagLeft ? [flagX - 230, flagX + 8] : [flagX - 8, flagX + 230];
  // "X ahead" goes to the first corner that neither the line nor the deciding flag runs through.
  const slots = [[left + 10, 'start'], [half - 10, 'end'], [half + 10, 'start'], [width - right - 10, 'end']];
  const side = (up, label) => {
    const clear = ([at, anchor]) => {
      const [from, to] = anchor === 'start' ? [at, at + 150] : [at - 150, at];
      const inFlag = decisive !== null && from < flagSpan[1] && to > flagSpan[0];
      return !inFlag && curve.every((v, i) => x(i + 1) < from || x(i - 1) > to || (up ? y(v) > top + 34 : y(v) < height - bottom - 34));
    };
    const [at, anchor] = slots.find(clear) ?? slots[0];
    return `<text class="side" x="${at}" y="${up ? top + 22 : height - bottom - 10}" text-anchor="${anchor}">${label}</text>`;
  };
  return `<svg class="chart" id="lead-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Running lead of ${names[0]} over ${names[1]}, ending at ${signed(curve[last])}">
    <clipPath id="ahead"><rect x="0" y="0" width="${width}" height="${y(0)}"/></clipPath>
    <clipPath id="behind"><rect x="0" y="${y(0)}" width="${width}" height="${height}"/></clipPath>
    ${grid}
    <path class="area tone-${botTone(log.bots[0])}" clip-path="url(#ahead)" d="${area}"/>
    <path class="area tone-${botTone(log.bots[1])}" clip-path="url(#behind)" d="${area}"/>
    <line class="half" x1="${half}" x2="${half}" y1="${top}" y2="${height - bottom}"/>
    <text class="leg" x="${(left + half) / 2}" y="${height - 5}" text-anchor="middle">Leg 1</text>
    <text class="leg" x="${(half + width - right) / 2}" y="${height - 5}" text-anchor="middle">Leg 2, seats swapped</text>
    ${side(true, `▲ ${names[0]} ahead`)}
    ${side(false, `▼ ${names[1]} ahead`)}
    ${flag}
    <path class="line" d="${line}"/>
    <line class="cursor" x1="${x(at)}" x2="${x(at)}" y1="${top}" y2="${height - bottom}"/>
    <circle class="dot" cx="${x(at)}" cy="${y(curve[at])}" r="6"/>
    <line class="hover" id="chart-hover" x1="0" x2="0" y1="${top}" y2="${height - bottom}"/>
  </svg>`;
}

/** The step under a pointer on the lead chart. */
export function chartStep(svg, clientX, steps) {
  const box = svg.getBoundingClientRect();
  const px = ((clientX - box.left) / box.width) * CHART.width;
  const i = Math.round(((px - CHART.left) / (CHART.width - CHART.left - CHART.right)) * steps);
  const step = Math.min(steps, Math.max(1, i));
  return { step: step - 1, x: CHART.left + (step / steps) * (CHART.width - CHART.left - CHART.right) };
}
