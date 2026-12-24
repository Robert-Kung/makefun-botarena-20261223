// App state, routing and events. Every number on screen comes from a duel the engine has just run or audited.
import { exportDuelLogJson, importDuelLogJson } from '../core/replay-io.js';
import { runDualLegDuel, verifyDuelLog } from '../core/engine.js';
import { runRoundRobinLeaderboard } from '../core/tournament.js';
import { compareBotVersions } from '../core/version-diff.js';
import { ALL_BOTS, LEAGUE_BOTS, TaktikV1, TaktikV2, ZufallFix } from '../games/delivery/bots.js';
import { DELIVERY_GAME, DELIVERY_RULES } from '../games/delivery/rules.js';
import { botKey, chartStep, decisiveStep, duelNames, leadCurve, signed } from './parts.js';
import { EXAMPLE_BOT, arenaControls, arenaStage, compareView, developerView, leaderboardView, replayControls, replayStage } from './views.js';

const state = {
  view: 'arena', bots: ALL_BOTS, x: TaktikV2, y: ZufallFix, log: null, audit: null, imported: false,
  cursor: 0, revealed: false, playing: false, speed: 1,
  leagueSetup: { first: 101, count: 12 }, league: null,
  compareSetup: { first: 101, count: 6 }, before: TaktikV1, after: TaktikV2, comparison: null, compareFocus: null, showAllFlips: false,
  draft: '', draftReport: null,
};
const VIEWS = ['arena', 'replay', 'leaderboard', 'compare', 'developer'];
const LAST_STEP = DELIVERY_RULES.orders * 2 - 1;
const SEED = /^[\w-]{1,12}$/;
const $ = (id) => document.getElementById(id);
const botFor = (key, fallback) => ALL_BOTS.find((b) => botKey(b) === key) ?? fallback;
let timer = 0;

// ---- state changes ----

function openDuel({ x = state.x, y = state.y, seed, step = null }) {
  const log = runDualLegDuel(DELIVERY_GAME, x, y, seed);
  Object.assign(state, { x, y, imported: false });
  showLog(log, verifyDuelLog(DELIVERY_GAME, log, ALL_BOTS), step);
}

function showLog(log, audit, step = null) {
  stop();
  Object.assign(state, { log, audit, cursor: step ?? decisiveStep(log) ?? LAST_STEP, revealed: true, draft: exportDuelLogJson(log), draftReport: null });
}

const seedList = ({ first, count }) => Array.from({ length: count }, (_, i) => String(first + i));

function runLeague() {
  state.league = runRoundRobinLeaderboard(DELIVERY_GAME, LEAGUE_BOTS, seedList(state.leagueSetup));
}

function runComparison() {
  const { before, after } = state;
  const opponents = LEAGUE_BOTS.filter((b) => b.id !== before.id && b.id !== after.id);
  state.comparison = compareBotVersions(DELIVERY_GAME, before, after, opponents, seedList(state.compareSetup));
  Object.assign(state, { compareFocus: null, showAllFlips: false });
}

function go(view) {
  if (view !== state.view) stop();
  state.view = view;
  if (view !== 'arena') state.revealed = true;
  render();
}

function seek(step) {
  state.cursor = Math.min(LAST_STEP, Math.max(0, step));
  state.revealed = true;
}

/** In the live duel an order is first shown sealed, then opened; a replay goes straight from result to result. */
function advance() {
  if (!state.revealed) state.revealed = true;
  else if (state.cursor < LAST_STEP) {
    state.cursor++;
    state.revealed = state.view !== 'arena';
  }
}

const finished = () => state.cursor === LAST_STEP && state.revealed;

function stop() {
  clearTimeout(timer);
  state.playing = false;
}

function play() {
  if (finished()) Object.assign(state, { cursor: 0, revealed: state.view !== 'arena' });
  state.playing = true;
  schedule();
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    advance();
    if (finished()) stop();
    else schedule();
    renderStage();
  }, (state.revealed ? 1300 : 800) / state.speed);
}

// ---- rendering ----

function render() {
  for (const tab of document.querySelectorAll('[role=tab]')) {
    const on = tab.dataset.view === state.view;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
  }
  $('screen').className = `screen ${state.view}`;
  $('screen').setAttribute('aria-labelledby', `tab-${state.view}`);
  const { view } = state;
  if (view === 'leaderboard' && !state.league) runLeague();
  if (view === 'compare' && !state.comparison) runComparison();
  $('controls').innerHTML = view === 'arena' ? arenaControls(state) : view === 'replay' ? replayControls(state) : '';
  renderStage();
}

function renderStage() {
  const focused = document.activeElement?.id;
  const opened = document.querySelector('.all-orders')?.open;
  $('stage').innerHTML = { arena: arenaStage, replay: replayStage, leaderboard: leaderboardView, compare: compareView, developer: developerView }[state.view](state);
  if (opened && state.view === 'replay') document.querySelector('.all-orders').open = true;
  if (focused) $(focused)?.focus({ preventScroll: true });
  const query = new URLSearchParams({ view: state.view, seed: state.log.seed, x: botKey(state.x), y: botKey(state.y), step: state.cursor + 1 });
  // An imported log cannot be rebuilt from an address, so the address bar keeps only the screen.
  history.replaceState(null, '', state.imported ? `?view=${state.view}` : `?${query}`);
}

function say(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => { $('notice').hidden = true; }, 4000);
}

// ---- logs in and out ----

function exportLog() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([exportDuelLogJson(state.log)], { type: 'application/json' }));
  link.download = `botarena-${state.log.seed}-${state.log.hash.slice(0, 12)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  say(`Exported ${link.download}`);
}

/** Opens a log in Replay, altered or not: the hash badge says which. Text that is no duel log is refused. */
function importLog(text) {
  let read;
  try { read = importDuelLogJson(text, DELIVERY_GAME, ALL_BOTS); } catch (err) {
    Object.assign(state, { draft: text, draftReport: { error: err.message } });
    return go('developer');
  }
  const [x, y] = read.log.bots.map((b, i) => botFor(botKey(b), [state.x, state.y][i]));
  Object.assign(state, { x, y, imported: true });
  showLog(read.log, read.audit);
  go('replay');
  say(read.audit.ok ? 'Log imported. Its hash checks out.' : 'Log imported, but it was altered.');
}

function checkDraft() {
  state.draft = $('log-text').value;
  try { state.draftReport = importDuelLogJson(state.draft, DELIVERY_GAME, ALL_BOTS).audit; } catch (err) { state.draftReport = { error: err.message }; }
  renderStage();
}

/** Raises the first bid in the text by one and leaves the old hash in place, to show the check catching it. */
function alterDraft() {
  try {
    const log = JSON.parse($('log-text').value);
    const step = log.legs[0].steps.find((s) => s.actions.some(Number.isInteger));
    step.actions[step.actions.findIndex(Number.isInteger)]++;
    $('log-text').value = exportDuelLogJson(log);
  } catch { /* not a duel log: the check below says so */ }
  checkDraft();
}

async function copyExample() {
  try {
    await navigator.clipboard.writeText(EXAMPLE_BOT);
    say('Example copied.');
  } catch {
    getSelection().selectAllChildren($('example'));
    say('Example selected. Press Ctrl+C to copy.');
  }
}

// ---- events ----

const ACTIONS = {
  prev() { stop(); if (state.revealed || state.cursor > 0) seek(state.cursor - 1); },
  next() { stop(); advance(); },
  play() { if (state.playing) stop(); else play(); },
  speed() { state.speed = { 1: 2, 2: 4, 4: 1 }[state.speed]; if (state.playing) schedule(); },
  decide() { stop(); seek(decisiveStep(state.log) ?? LAST_STEP); },
  leg({ leg }) { stop(); seek(Number(leg) * DELIVERY_RULES.orders + (state.cursor % DELIVERY_RULES.orders)); },
  seek({ step }) { stop(); seek(Number(step)); },
  'more-flips'() { state.showAllFlips = !state.showAllFlips; },
  'clear-focus'() { state.compareFocus = null; },
  'focus-duel'({ opponent, seed }) {
    const same = state.compareFocus?.opponent === opponent && state.compareFocus.seed === seed;
    state.compareFocus = same ? null : { opponent, seed };
  },
  'load-current'() { Object.assign(state, { draft: exportDuelLogJson(state.log), draftReport: null }); },
};
/** Actions that render for themselves. */
const COMMANDS = {
  'open-duel'({ x, y, seed, step }) { openDuel({ x: botFor(x), y: botFor(y), seed, step: step === undefined ? null : Number(step) }); go('replay'); },
  export: exportLog,
  'pick-file'() { $('file').click(); },
  verify: checkDraft,
  tamper: alterDraft,
  'open-draft'() { importLog($('log-text').value); },
  'copy-example': copyExample,
};
const FORMS = {
  run(data) {
    openDuel({ x: botFor(data.get('x')), y: botFor(data.get('y')), seed: data.get('seed') });
    Object.assign(state, { cursor: 0, revealed: false });
    play();
  },
  /** Same bots, another seed. An imported log's bots may not be ours, so this uses the ones picked in the live duel. */
  reopen(data) { openDuel({ seed: data.get('seed') }); },
  league(data) { state.leagueSetup = { first: Number(data.get('first')), count: Number(data.get('count')) }; runLeague(); },
  compare(data) {
    state.compareSetup = { first: Number(data.get('first')), count: Number(data.get('count')) };
    Object.assign(state, { before: botFor(data.get('before')), after: botFor(data.get('after')) });
    runComparison();
  },
};

document.addEventListener('click', ({ target, clientX }) => {
  const tab = target.closest('[role=tab]');
  if (tab) return go(tab.dataset.view);
  const chart = target.closest('#lead-chart');
  const button = target.closest('[data-act]');
  if (!button && !chart) return;
  if (button && COMMANDS[button.dataset.act]) return COMMANDS[button.dataset.act](button.dataset);
  if (button) ACTIONS[button.dataset.act](button.dataset);
  else ACTIONS.seek({ step: chartStep(chart, clientX, LAST_STEP + 1).step });
  renderStage();
});

document.addEventListener('submit', (event) => {
  event.preventDefault();
  FORMS[event.target.dataset.submit](new FormData(event.target));
  render();
});

document.addEventListener('pointermove', ({ target, clientX }) => {
  const chart = target.closest?.('#lead-chart');
  if (!chart) return;
  const { step, x } = chartStep(chart, clientX, LAST_STEP + 1);
  const line = $('chart-hover');
  line.setAttribute('x1', x);
  line.setAttribute('x2', x);
  const lead = leadCurve(state.log)[step + 1];
  const names = duelNames(state.log);
  const half = DELIVERY_RULES.orders;
  $('chart-tip').textContent = `Leg ${Math.floor(step / half) + 1}, order ${(step % half) + 1}: ${lead === 0 ? 'level' : `${names[lead > 0 ? 0 : 1]} ${signed(Math.abs(lead))}`}`;
});

document.addEventListener('keydown', (event) => {
  const { key, target } = event;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (target.matches('[role=tab]') && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    const next = VIEWS[(VIEWS.indexOf(state.view) + (key === 'ArrowRight' ? 1 : 4)) % 5];
    go(next);
    return $(`tab-${next}`).focus();
  }
  if (!['arena', 'replay'].includes(state.view) || target.matches('input, select, textarea')) return;
  if (key === ' ' && target.matches('button, a, summary')) return;
  const act = { ArrowLeft: 'prev', ArrowRight: 'next', ' ': 'play' }[key];
  if (!act) return;
  event.preventDefault();
  ACTIONS[act]();
  renderStage();
});

document.addEventListener('input', ({ target }) => {
  if (target.id === 'log-text') state.draft = target.value;
});

$('file').addEventListener('change', async ({ target }) => {
  const [file] = target.files;
  target.value = '';
  if (file) importLog(await file.text());
});

// ---- opening from the address: ?view=replay&seed=1117&x=taktik@2&y=zufall@1&step=56 (shot= is the same as view=) ----

const query = new URLSearchParams(location.search);
const view = query.get('view') ?? query.get('shot');
const seed = query.get('seed') ?? '';
const step = Number(query.get('step'));
if (VIEWS.includes(view)) state.view = view;
openDuel({
  x: botFor(query.get('x'), state.x),
  y: botFor(query.get('y'), state.y),
  seed: SEED.test(seed) ? seed : '1117',
  step: Number.isInteger(step) && step >= 1 && step <= LAST_STEP + 1 ? step - 1 : null,
});
// Without a step to stop at, the live duel starts at its first sealed order.
if (state.view === 'arena' && !query.get('step')) Object.assign(state, { cursor: 0, revealed: false });
render();
