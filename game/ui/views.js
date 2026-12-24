// The five screens. Each takes app state and returns markup; nothing here changes state or decides a duel.
import { shortHash } from '../core/engine.js';
import { DELIVERY_RULES as RULES, REASON_LABELS, explainOrderOutcome, isUnservable, orderCost } from '../games/delivery/rules.js';
import {
  badge, botKey, botLabel, botTone, decisiveStep, duelNames, esc, leadCurve, plural, renderLeadChart, renderTimeline, seatEffect, signed, stepAt, stepWinner,
} from './parts.js';

const options = (bots, chosen) => bots.map((b) => `<option value="${botKey(b)}"${botKey(b) === botKey(chosen) ? ' selected' : ''}>${esc(botLabel(b))}</option>`).join('');
const isTie = (step) => step.reasons.includes('TIE_SEAT');
/** What happened on an order; a tie leads with the rule that settled it. */
const ruling = (order, step, names) => `${isTie(step) ? `<strong class="tie">Both bid ${step.actions[step.winner]} → Seat A wins</strong>` : ''}${esc(explainOrderOutcome(order, step, names))}`;
const VALID_BIDS = `Valid: above cost (${RULES.unitCost} × size), up to ceiling, within capacity`;
const SEED_FIELD = 'maxlength="12" pattern="[A-Za-z0-9_\\-]{1,12}" title="1 to 12 letters, digits, _ or -" autocomplete="off" spellcheck="false" required';

// ---- live duel ----

export function arenaControls({ bots, x, y, log }) {
  return `<form class="setup" data-submit="run">
    <label>Bot 1<select name="x">${options(bots, x)}</select></label>
    <label>Bot 2<select name="y">${options(bots, y)}</select></label>
    <label>Seed<input name="seed" value="${esc(log.seed)}" ${SEED_FIELD}></label>
    <button class="primary" id="run">Run duel</button>
  </form>
  <dl class="proof"><div><dt>Seed</dt><dd id="arena-seed">${esc(log.seed)}</dd></div><div><dt>Log hash</dt><dd id="arena-hash">${shortHash(log.hash)}</dd></div></dl>`;
}

export function arenaStage(state) {
  const { log, cursor, revealed } = state;
  const at = stepAt(log, cursor);
  const names = duelNames(log);
  const card = (c) => botCard(state, at, c, names[c]);
  return `<div class="floor">${card(0)}${waybill(state, at, names)}${card(1)}</div>
    <section class="deck panel">${transport(state)}${renderTimeline(log, cursor, decisiveStep(log), revealed)}
      <p class="strip"><b>Lowest valid bid wins</b><span>${VALID_BIDS}</span><b>Tie-break: ${RULES.tieBreak}</b><span>${seatNote(log)}</span></p>
    </section>`;
}

/** A seat's capacity and score before or after the step on show. */
function seatNow({ log, revealed }, { leg, index }, seat) {
  if (revealed) return log.legs[leg].steps[index].after[seat];
  return index ? log.legs[leg].steps[index - 1].after[seat] : { capacity: RULES.capacity, score: 0 };
}

function botCard(state, at, c, name) {
  const { log, revealed } = state;
  const seat = at.seating.indexOf(c);
  const now = seatNow(state, at, seat);
  const legScores = at.leg === 0 ? [now.score, null] : [log.legs[0].scores[c], now.score];
  const won = revealed && stepWinner(at) === c;
  const spent = won ? at.order.size : 0;
  const segments = Array.from({ length: RULES.capacity }, (_, i) => `<i class="${i < now.capacity ? 'full' : i < now.capacity + spent ? 'spent' : ''}"></i>`).join('');
  return `<section class="bot panel tone-${botTone(log.bots[c])}${won ? ' won' : ''}" id="card-${c}">
    <header>${badge(log.bots[c])}<h2>${esc(name)}</h2><p class="seat pill">Seat ${'AB'[seat]}${seat === 0 ? ' · wins ties' : ''}</p></header>
    <p class="total"><span>Total profit</span><strong>${legScores[0] + (legScores[1] ?? 0)}</strong>${won ? `<em class="pill">+${at.step.gain} this order</em>` : ''}</p>
    <dl class="legs"><div><dt>Leg 1</dt><dd>${legScores[0]}</dd></div><div><dt>Leg 2</dt><dd>${legScores[1] ?? '–'}</dd></div></dl>
    <p class="load"><span>Capacity left</span><b>${now.capacity}<small> / ${RULES.capacity}</small></b></p>
    <div class="bar" role="img" aria-label="${now.capacity} of ${RULES.capacity} units left">${segments}</div>
  </section>`;
}

function waybill(state, at, names) {
  const { log, cursor, revealed } = state;
  const { order, step, seating } = at;
  const cost = orderCost(order);
  const crates = Array.from({ length: 5 }, (_, i) => `<i class="${i < order.size ? 'on' : ''}"></i>`).join('');
  return `<section class="waybill panel" id="waybill">
    <header><h1>Order ${at.index + 1}<small> / ${RULES.orders}</small></h1><span class="pill">Leg ${at.leg + 1} of 2</span></header>
    <dl class="terms">
      <div><dt>Size</dt><dd>${order.size}<span class="crates" aria-hidden="true">${crates}</span></dd></div>
      <div><dt>Cost ${RULES.unitCost} × ${order.size}</dt><dd>${cost}</dd></div>
      <div><dt>Ceiling</dt><dd>${order.ceiling}</dd></div>
      <div><dt>Valid bids</dt><dd>${isUnservable(order) ? 'none' : cost + 1 === order.ceiling ? order.ceiling : `${cost + 1}–${order.ceiling}`}</dd></div>
    </dl>
    <div class="bids">${[0, 1].map((c) => bidSlip(log, step, seating.indexOf(c), c, revealed, names[c])).join('')}</div>
    <div class="verdict" id="verdict" aria-live="polite">${revealed ? ruling(order, step, seating.map((c) => names[c])) : 'Both bids are sealed. Neither bot sees the other.'}</div>
    <p class="turn">${revealed ? turnOfEvents(log, cursor, names) : ''}</p>
  </section>`;
}

function bidSlip(log, step, seat, c, revealed, name) {
  const reason = step.reasons[seat];
  const tone = `tone-${botTone(log.bots[c])}`;
  const who = `<p>${badge(log.bots[c])}${esc(name)}</p>`;
  if (!revealed) return `<div class="slip sealed ${tone}">${who}<strong>Sealed</strong><span class="pill">Bid hidden</span></div>`;
  const bid = step.actions[seat];
  const shown = bid === null ? 'Pass' : typeof bid === 'number' ? bid : '?';
  return `<div class="slip ${tone} ${reason === 'WON' ? 'winner' : ''}">${who}<strong>${shown}</strong><span class="pill">${reason === 'WON' ? `✓ Winner${isTie(step) ? ' · Seat A' : ''}` : REASON_LABELS[reason]}</span></div>`;
}

/** What the step did to the duel as a whole: the result at the end, a change of lead, or the lead as it stands. */
function turnOfEvents(log, cursor, names) {
  const curve = leadCurve(log);
  const [was, now] = [curve[cursor], curve[cursor + 1]];
  const lead = now === 0 ? 'The duel is level.' : `${esc(names[now > 0 ? 0 : 1])} leads by ${Math.abs(now)}.`;
  if (cursor === curve.length - 2) {
    if (now === 0) return `<b>Draw, ${log.totals.join(' : ')}.</b>`;
    const [w, l] = now > 0 ? [0, 1] : [1, 0];
    const before = Math.sign(was) === Math.sign(now) ? '' : was === 0 ? ' It was level before this order.' : ` It was ${Math.abs(was)} behind before this order.`;
    return `<b>${esc(names[w])} wins the duel ${log.totals[w]} : ${log.totals[l]}.</b>${before}`;
  }
  return Math.sign(was) !== Math.sign(now) && now !== 0 && was !== 0 ? `<b>Lead change.</b> ${esc(names[now > 0 ? 0 : 1])} was ${Math.abs(was)} behind, now leads by ${Math.abs(now)}.` : lead;
}

function transport({ playing, speed, cursor, log }, note = '') {
  const { leg } = stepAt(log, cursor);
  const legButton = (l) => `<button id="leg-${l}" data-act="leg" data-leg="${l}" aria-pressed="${leg === l}">Leg ${l + 1}</button>`;
  return `<div class="transport">
    <button id="prev" data-act="prev" aria-label="Previous order">Back</button>
    <button id="play" class="primary" data-act="play">${playing ? 'Pause' : 'Play'}</button>
    <button id="next" data-act="next" aria-label="Next order">Next</button>
    <button id="speed" data-act="speed" aria-label="Playback speed">${speed}×</button>
    <button id="decide" data-act="decide">${decisiveStep(log) === null ? 'Final order' : 'Deciding order'}</button>
    <span class="seat-note">${note}</span>
    <span class="legs-switch">${legButton(0)}${legButton(1)}</span>
  </div>`;
}

function seatNote(log) {
  const { ties, shift } = seatEffect(log);
  return `${plural(ties, 'tied bid')} in this duel · swapping seats moved the margin by ${plural(shift, 'point')}`;
}

// ---- replay ----

export function replayControls({ log, audit }) {
  const mark = audit.ok ? '<strong class="stamp ok" id="hash-state">✓ Hash verified</strong>' : '<strong class="stamp bad" id="hash-state">✗ Log altered</strong>';
  return `<form class="ident" data-submit="reopen">
      <label>Seed<input id="replay-seed" name="seed" value="${esc(log.seed)}" size="${Math.max(4, log.seed.length)}" ${SEED_FIELD}></label>
      <button id="reopen">Open seed</button>
    </form>
    <dl class="ident"><dt>Log hash</dt><dd id="replay-hash">${shortHash(log.hash)}</dd></dl>${mark}`;
}

export function replayStage(state) {
  const { log, cursor, audit } = state;
  const at = stepAt(log, cursor);
  const names = duelNames(log);
  const outcome = log.result === 'draw' ? 'Draw' : `${esc(names[log.result === 'x' ? 0 : 1])} wins`;
  const row = (c) => {
    const seat = at.seating.indexOf(c);
    const bid = at.step.actions[seat];
    return `<tr class="${at.step.reasons[seat] === 'WON' ? 'winner' : ''}"><th>${badge(log.bots[c])}${esc(names[c])}</th><td>${bid === null ? 'Pass' : esc(bid)}</td><td>${at.step.after[seat].capacity}</td><td>${at.step.after[seat].score + (at.leg ? log.legs[0].scores[c] : 0)}</td></tr>`;
  };
  const faults = audit.checks.filter((c) => !c.ok);
  return `${faults.length ? `<p class="fault" role="alert"><b>This log does not check out.</b> ${faults.map((f) => `${f.label}: failed, ${esc(f.detail)}`).join('. ')}.</p>` : ''}
  <div class="review">
    <section class="panel"><header class="chart-head"><h2>${badge(log.bots[0])}${esc(names[0])} <b>${log.totals[0]} : ${log.totals[1]}</b> ${esc(names[1])}${badge(log.bots[1])}</h2><span id="chart-tip">Final score · lead after each order</span></header>
      ${renderLeadChart(log, cursor, decisiveStep(log))}</section>
    <section class="panel ruling" id="ruling"><h1>${outcome}</h1>
      <h3>Leg ${at.leg + 1}, order ${at.index + 1}</h3>
      <p class="mini-terms">Size ${at.order.size} · cost ${orderCost(at.order)} · ceiling ${at.order.ceiling}</p>
      <table><thead><tr><th>Bot</th><th>Bid</th><th>Units left</th><th>So far</th></tr></thead><tbody>${row(0)}${row(1)}</tbody></table>
      <div class="verdict">${ruling(at.order, at.step, at.seating.map((c) => names[c]))}</div>
    </section>
  </div>
  <section class="deck panel">${transport(state, `${VALID_BIDS} · <b>Tie-break: ${RULES.tieBreak}</b><br>${seatNote(log)}`)}${renderTimeline(log, cursor, decisiveStep(log))}</section>
  <section class="dock"><b>Developer</b><code>decide({ size, ceiling, remainingCapacity })</code><button id="dock-export" data-act="export">Export JSON</button><button id="dock-import" data-act="pick-file">Import JSON</button></section>
  <details class="panel all-orders"><summary>All 60 orders as a table</summary>${orderTable(log, names)}</details>`;
}

function orderTable(log, names) {
  const rows = Array.from({ length: log.rounds.length * 2 }, (_, i) => {
    const at = stepAt(log, i);
    const who = stepWinner(at);
    const bids = [0, 1].map((c) => { const bid = at.step.actions[at.seating.indexOf(c)]; return `<td>${bid === null ? 'pass' : esc(bid)}</td>`; }).join('');
    return `<tr><td>${at.leg + 1}</td><td>${at.index + 1}</td><td>${at.order.size}</td><td>${orderCost(at.order)}</td><td>${at.order.ceiling}</td>${bids}<td>${who === null ? 'nobody' : esc(names[who])}</td><td>${at.step.gain}</td></tr>`;
  });
  return `<table class="plain"><thead><tr><th>Leg</th><th>Order</th><th>Size</th><th>Cost</th><th>Ceiling</th><th>${esc(names[0])} bid</th><th>${esc(names[1])} bid</th><th>Winner</th><th>Profit</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

// ---- leaderboard ----

const seedForm = (submit, { first, count }, extra = '') => `<form class="setup" data-submit="${submit}">${extra}
  <label>First seed<input name="first" type="number" min="1" max="900000" value="${first}" required></label>
  <label>Seeds<select name="count">${[6, 12, 24, 48].map((n) => `<option${n === count ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
  <button class="primary">Run</button></form>`;

export function leaderboardView({ league, leagueSetup }) {
  const { rows, matrix, seeds } = league;
  const cell = (row, col) => {
    const m = matrix[row.index][col.index];
    const mirror = row === col;
    const share = Math.round((m.w / seeds.length) * 60);
    const label = `${esc(botLabel(row.bot))} against ${esc(botLabel(col.bot))}: ${m.w} wins, ${m.d} draws, ${m.l} losses. Open seed ${seeds[0]}`;
    return `<td class="versus${mirror ? ' mirror' : ''}"><button class="tone-${botTone(row.bot)}" style="--share:${mirror ? 0 : share}%" data-act="open-duel" data-x="${botKey(row.bot)}" data-y="${botKey(col.bot)}" data-seed="${seeds[0]}" aria-label="${label}" title="${label}">${m.w}-${m.d}-${m.l}</button></td>`;
  };
  const line = (row, rank) => `<tr><td class="rank">${rank + 1}</td><th scope="row">${badge(row.bot)}${esc(botLabel(row.bot))}</th>
    <td class="points">${row.points}</td><td>${row.w}</td><td>${row.d}</td><td>${row.l}</td><td>${row.average.toFixed(1)}</td>${rows.map((col) => cell(row, col)).join('')}</tr>`;
  return `<div class="title-row"><h1>Leaderboard</h1>${seedForm('league', leagueSetup)}</div>
    <section class="panel league"><table id="standings"><thead><tr><th aria-label="Rank"></th><th>Bot</th><th>Pts</th><th>W</th><th>D</th><th>L</th><th>Avg</th>${rows.map((r) => `<th class="against" title="vs ${esc(botLabel(r.bot))}" aria-label="versus ${esc(botLabel(r.bot))}"><span>vs</span>${badge(r.bot)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(line).join('')}</tbody></table></section>
    <p class="strip facts"><b>Pts = 3 × W + D</b><span>Avg: profit per duel</span><span>${plural(seeds.length, 'seed')} each, both seats</span><span>Cells: W-D-L, click to replay seed ${seeds[0]}</span><span>Self-play always draws, not ranked</span></p>`;
}

// ---- version comparison ----

const FEW_FLIPS = 3;
const holderText = { self: 'won', opponent: 'lost', nobody: 'no sale' };
const bidText = (side) => (side.action === null ? 'pass' : esc(side.action));

export function compareView({ comparison: c, compareSetup, compareFocus, bots, showAllFlips }) {
  const [was, now] = [botLabel(c.before), botLabel(c.after)].map(esc);
  const title = c.before.id === c.after.id ? `${esc(c.after.name)} v${c.after.version} vs v${c.before.version}` : `${now} vs ${was}`;
  const seeds = [...new Set(c.duels.map((d) => d.seed))];
  const opponents = [...new Set(c.duels.map((d) => d.opponent))];
  const inFocus = (item) => !compareFocus || (botKey(item.opponent) === compareFocus.opponent && item.seed === compareFocus.seed);
  const flips = c.flips.filter(inFocus).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const heat = Math.max(1, ...c.duels.map((d) => Math.abs(d.delta)));
  const cell = (opponent, seed) => {
    const d = c.duels.find((q) => q.opponent === opponent && q.seed === seed);
    const on = compareFocus && inFocus(d);
    return `<td><button class="${d.delta < 0 ? 'down' : 'up'}" style="--share:${Math.round((Math.abs(d.delta) / heat) * 55)}%" aria-pressed="${Boolean(on)}" data-act="focus-duel" data-opponent="${botKey(opponent)}" data-seed="${seed}" title="${esc(botLabel(opponent))}, seed ${seed}: ${d.scores[0]} → ${d.scores[1]}">${signed(d.delta)}</button></td>`;
  };
  const line = (opponent) => `<tr><th scope="row">${badge(opponent)}${esc(botLabel(opponent))}</th>${seeds.map((s) => cell(opponent, s)).join('')}<td class="sum">${signed(c.duels.filter((d) => d.opponent === opponent).reduce((t, d) => t + d.delta, 0))}</td></tr>`;
  const place = (f) => `${esc(botLabel(f.opponent))}, seed ${f.seed}, leg ${f.leg + 1}, order ${f.index + 1}`;
  const jump = (f) => `data-act="open-duel" data-x="${botKey(c.after)}" data-y="${botKey(f.opponent)}" data-seed="${f.seed}" data-step="${f.leg * RULES.orders + f.index}"`;
  const flip = (f) => `<li><button ${jump(f)} title="Open in Replay">
    <span class="where">${badge(f.opponent)}vs ${esc(botLabel(f.opponent))} · seed ${f.seed} · leg ${f.leg + 1}<i>${holderText[f.before.holder]} → ${holderText[f.after.holder]}</i></span>
    <span class="change"><small>#${f.index + 1}</small> ${bidText(f.before)} → ${bidText(f.after)}</span><b class="${f.delta < 0 ? 'down' : 'up'}">${signed(f.delta)}</b></button></li>`;
  const first = (compareFocus ? c.duels.find(inFocus) : c).firstDivergence;
  const shown = showAllFlips ? flips : flips.slice(0, FEW_FLIPS);
  return `<div class="title-row"><div><h1>${title}</h1><p class="hint">Same ${plural(opponents.length, 'opponent')}, same ${plural(seeds.length, 'seed')}. W-D-L ${c.records[0].join('-')} before, <b>${c.records[1].join('-')}</b> after.</p></div>
      ${seedForm('compare', compareSetup, `<label>Before<select name="before">${options(bots, c.before)}</select></label><label>After<select name="after">${options(bots, c.after)}</select></label>`)}</div>
    <section class="kpi panel"><p class="big ${c.totalDelta < 0 ? 'down' : c.totalDelta > 0 ? 'up' : ''}" id="total-delta">${signed(c.totalDelta)} <small>pts</small></p>
      <div class="ledger"><i>=</i><p><b id="flip-delta">${signed(c.flipDelta)}</b>${plural(c.flips.length, 'order')} changed winner</p><i>+</i><p><b id="reprice-delta">${signed(c.repricedDelta)}</b>${plural(c.repriced.length, 'order')} won both times, repriced</p></div>
      <p class="sums"><span>Total points</span><b>${c.totals[0]} → ${c.totals[1]}</b></p></section>
    <div class="diff">
      <section class="panel"><h2>Points gained per duel</h2><p class="hint">Click a cell to filter orders</p><table class="heat"><thead><tr><th>Seed</th>${seeds.map((s) => `<th>${s}</th>`).join('')}<th>Sum</th></tr></thead><tbody>${opponents.map(line).join('')}</tbody></table>
        <p class="first"><b>First divergence</b>${first ? `<button class="link" ${jump(first)}>${place(first)}</button>${was} ${bidWord(first.before)}, ${now} ${bidWord(first.after)}.` : 'None. Both versions bid the same throughout.'}</p></section>
      <section class="panel"><h2>Orders that changed winner${compareFocus ? ' <button class="link" data-act="clear-focus">show all duels</button>' : ''}</h2>
        <p class="hint">Order #, bid by ${was} → bid by ${now}, points gained</p>
        <ol class="flips" id="flips">${shown.map(flip).join('') || '<li>None in this duel.</li>'}</ol>
        ${flips.length > FEW_FLIPS ? `<button id="more-flips" data-act="more-flips">${showAllFlips ? `Show the largest ${FEW_FLIPS}` : `Show all ${flips.length}`}</button>` : ''}</section>
    </div>`;
}

const bidWord = (side) => (side.action === null ? 'passed' : `bid ${esc(side.action)}`);

// ---- developer ----

export const EXAMPLE_BOT = `import { createBotInterface } from '../../core/bot-interface.js';

export const HalfRoom = createBotInterface({
  id: 'half-room',
  name: 'Half Room',
  version: '1',
  create: () => ({
    decide({ size, ceiling, remainingCapacity }) {
      const cost = 3 * size;
      if (remainingCapacity < size || ceiling <= cost) return null;
      return cost + Math.ceil((ceiling - cost) / 2);
    },
  }),
});`;

export function developerView({ log, draft, draftReport }) {
  return `<div class="title-row"><h1>Developer</h1></div><div class="dev">
    <section class="panel"><h2>Bot interface</h2>
      <pre class="signature">decide({ size, ceiling, remainingCapacity }) → bid | null</pre>
      <table class="plain fields"><tbody>
        <tr><th>size</th><td>Capacity units the order takes, 1 to 5. Your cost is 3 × size.</td></tr>
        <tr><th>ceiling</th><td>Highest price allowed, 8 to 28.</td></tr>
        <tr><th>remainingCapacity</th><td>Your own units left this leg, from 24 down.</td></tr>
        <tr><th>returns</th><td>A whole number above cost and up to the ceiling, or <code>null</code> to pass. Anything else is rejected and logged with its reason.</td></tr>
      </tbody></table>
      <p>That is all a bot is told: no seed, order number, seat or rival. <code>create()</code> runs again for each leg, so nothing carries over. For the same log every time, use no clock and no <code>Math.random</code>.</p>
      <h3>Smallest useful bot</h3>
      <pre id="example">${esc(EXAMPLE_BOT)}</pre>
      <button id="copy-example" data-act="copy-example">Copy example</button>
      <p>Add it to <code>games/delivery/bots.js</code> and list it in <code>ALL_BOTS</code> to pick it here, or in <code>LEAGUE_BOTS</code> to rank it. Then reload the page.</p>
    </section>
    <section class="panel"><h2>Duel log</h2>
      <p>${duelNames(log).map(esc).join(' vs ')}, seed ${esc(log.seed)}, hash <code>${shortHash(log.hash)}</code></p>
      <div class="buttons"><button id="export" data-act="export">Export JSON</button><button id="import" data-act="pick-file">Import JSON</button><button id="load-current" data-act="load-current">Show current log</button><button id="tamper" data-act="tamper">Alter one bid</button></div>
      <label class="stack">Log text<textarea id="log-text" spellcheck="false">${esc(draft)}</textarea></label>
      <div class="buttons"><button id="verify" class="primary" data-act="verify">Check this log</button><button id="open-draft" data-act="open-draft">Open in Replay</button></div>
      <div id="audit" aria-live="polite">${auditReport(draftReport)}</div>
    </section></div>`;
}

function auditReport(report) {
  if (!report) return '<p>Checking recomputes the hash, replays the rules from the seed, and asks the same bots again.</p>';
  if (report.error) return `<p class="fault">${esc(report.error)}</p>`;
  return `<ul class="checks">${report.checks.map((c) => `<li class="${c.ok ? 'ok' : 'bad'}"><b>${c.ok ? '✓' : '✗'}</b>${c.label}${c.ok ? '' : `<span>${esc(c.detail)}</span>`}</li>`).join('')}</ul>`;
}
