import { last, type Seat } from '@boardgames/engine';
import { choices, type Move, type State } from './rules.ts';

/** Marks the cell that skips the fewest numbers, and gives up more to avoid a miss. */
export function bot(state: State, seat: Seat): Move | null {
  if (state.phase === 'roll') return { t: 'roll' };
  const p = state.players[seat]!;
  const rated = choices(state, seat)
    .map((move) => {
      const row = p.rows[move.row]!;
      const skipped = move.i - (row.length ? last(row) : -1) - 1;
      const early = move.i > 7 && row.length < 4 ? 1.5 : 0;
      return { move, cost: move.i === 10 ? -9 : skipped - row.length * 0.25 + early };
    })
    .sort((a, b) => a.cost - b.cost);
  const best = rated[0];
  const missLooms = state.phase === 'color' && !p.used;
  const limit = missLooms ? 3.2 : seat === state.current && state.phase === 'white' ? 1.3 : 1.1;
  return best && best.cost <= limit ? best.move : { t: 'skip' };
}
