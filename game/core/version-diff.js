// Two versions of a bot against the same opponents on the same seeds, reconciled order by order.
import { runDualLegDuel } from './engine.js';

/**
 * Every point of the total difference lands on one order: `flips` are orders whose winner changed, `repriced` orders
 * both versions won at different prices. So flipDelta + repricedDelta = totalDelta, always.
 */
export function compareBotVersions(game, before, after, opponents, seeds) {
  const duels = [];
  const flips = [];
  const repriced = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logs = [before, after].map((version) => runDualLegDuel(game, version, opponent, seed));
      const at = { opponent, seed };
      let firstDivergence = null;
      for (const [leg, { seating, steps }] of logs[0].legs.entries()) {
        const seat = seating.indexOf(0);
        for (const [index, was] of steps.entries()) {
          const now = logs[1].legs[leg].steps[index];
          const sides = [was, now].map((step) => ({
            action: step.actions[seat],
            holder: step.winner === null ? 'nobody' : step.winner === seat ? 'self' : 'opponent',
            gain: step.winner === seat ? step.gain : 0,
          }));
          const change = { ...at, leg, index, round: logs[0].rounds[index], before: sides[0], after: sides[1], delta: sides[1].gain - sides[0].gain };
          if (!firstDivergence && sides[0].action !== sides[1].action) firstDivergence = change;
          if (sides[0].holder !== sides[1].holder) flips.push(change);
          else if (change.delta !== 0) repriced.push(change);
        }
      }
      const scores = logs.map((log) => log.totals[0]);
      duels.push({ ...at, scores, delta: scores[1] - scores[0], results: logs.map((log) => ({ x: 'W', y: 'L', draw: 'D' })[log.result]), firstDivergence });
    }
  }
  const sum = (list) => list.reduce((total, item) => total + item.delta, 0);
  const record = (v) => ['W', 'D', 'L'].map((r) => duels.filter((d) => d.results[v] === r).length);
  return {
    before, after, duels, flips, repriced,
    totals: [0, 1].map((v) => duels.reduce((t, d) => t + d.scores[v], 0)),
    totalDelta: sum(duels), flipDelta: sum(flips), repricedDelta: sum(repriced),
    records: [record(0), record(1)],
    firstDivergence: duels.find((d) => d.firstDivergence)?.firstDivergence ?? null,
  };
}
