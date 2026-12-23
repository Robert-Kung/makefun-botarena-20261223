// Round robin: every pair of bots, every seed, both seats.
import { runDualLegDuel } from './engine.js';

/** Standings (3 points a win, 1 a draw) and the full bot-by-bot matrix, mirror matches on the diagonal unranked. */
export function runRoundRobinLeaderboard(game, bots, seeds) {
  const matrix = bots.map(() => []);
  for (let i = 0; i < bots.length; i++) {
    for (let j = i; j < bots.length; j++) {
      const cell = { w: 0, d: 0, l: 0, profitFor: 0, profitAgainst: 0 };
      for (const seed of seeds) {
        const { totals: [own, other] } = runDualLegDuel(game, bots[i], bots[j], seed);
        cell[own > other ? 'w' : own < other ? 'l' : 'd']++;
        cell.profitFor += own;
        cell.profitAgainst += other;
      }
      matrix[j][i] = { w: cell.l, d: cell.d, l: cell.w, profitFor: cell.profitAgainst, profitAgainst: cell.profitFor };
      matrix[i][j] = cell;
    }
  }
  const rows = bots.map((bot, i) => {
    const row = { bot, index: i, w: 0, d: 0, l: 0, profitFor: 0, profitAgainst: 0 };
    matrix[i].forEach((cell, j) => { if (j !== i) for (const key in cell) row[key] += cell[key]; });
    row.duels = row.w + row.d + row.l;
    row.points = 3 * row.w + row.d;
    row.average = row.duels ? row.profitFor / row.duels : 0;
    return row;
  });
  rows.sort((a, b) => b.points - a.points || b.profitFor - a.profitFor || (a.bot.id < b.bot.id ? -1 : 1));
  return { rows, matrix, seeds: [...seeds] };
}
