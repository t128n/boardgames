import { last, type Random, type Seat } from '@boardgames/engine';
import { column, fullDeck, type Move, type Player, type State } from './rules.ts';

type Grid = Player['grid'];

/** The average of every card nobody has seen, which is the best guess for a face-down card. */
function unseenMean(state: State): number {
  const cards = [state.held, ...state.discard, ...state.players.flatMap((p) => p.grid)];
  const seen = cards.flatMap((c) => (c?.up ? [c.v!] : []));
  const deck = fullDeck();
  const left = deck.length - seen.length;
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  return left > 0 ? (sum(deck) - sum(seen)) / left : 5;
}

function estimate(grid: Grid, mean: number, valuePairs: boolean): number {
  let points = 0;
  for (let c = 0; c < 4; c++) {
    const cards = column(c).flatMap((k) => grid[k] ?? []);
    const up = cards.filter((card) => card.up).map((card) => card.v!);
    if (up.length === 3 && up[0] === up[1] && up[1] === up[2]) continue;
    points += up.reduce((a, b) => a + b, 0) + (cards.length - up.length) * mean;
    const pair = up.find((v, i) => up.indexOf(v) !== i);
    if (valuePairs && pair !== undefined && pair > 0) points -= pair / 2;
  }
  return points;
}

function plan(state: State, seat: Seat, card: number | null, random: Random) {
  const { grid } = state.players[seat]!;
  const mean = unseenMean(state);
  const early = state.ender === null;
  const now = estimate(grid, mean, early);
  const rival = Math.min(
    ...state.players.flatMap((p, i) => (i === seat ? [] : [estimate(p.grid, mean, false)])),
  );
  /** Ending the round while behind risks doubled points. */
  const endCost = (next: Grid) => {
    if (!early || next.some((c) => c && !c.up)) return 0;
    const mine = estimate(next, mean, false);
    return mine > rival - 3 ? Math.max(4, mine) : -3;
  };
  const withCard = (i: number, v: number) => grid.map((c, k) => (k === i ? { v, up: true } : c));

  let best = { gain: Number.NEGATIVE_INFINITY, i: -1 };
  if (card !== null) {
    grid.forEach((c, i) => {
      if (!c) return;
      const next = withCard(i, card);
      const gain = now - estimate(next, mean, early) - endCost(next) + (c.up ? 0 : 0.3);
      if (gain > best.gain) best = { gain, i };
    });
  }
  const hidden = grid.flatMap((c, i) => (c && !c.up ? [i] : []));
  if (!hidden.length) return { best, flipGain: Number.NEGATIVE_INFINITY, flipAt: -1 };
  const flipAt = hidden[Math.floor(random() * hidden.length)]!;
  return { best, flipGain: 0.3 - endCost(withCard(flipAt, mean)), flipAt };
}

/** Uses only face-up cards and the discards. */
export function bot(state: State, seat: Seat, random: Random): Move | null {
  switch (state.phase) {
    case 'reveal':
      return { t: 'reveal', i: plan(state, seat, null, random).flipAt };
    case 'turn': {
      const { best } = plan(state, seat, last(state.discard).v, random);
      return best.gain >= 2.5 ? { t: 'take', i: best.i } : { t: 'draw' };
    }
    case 'drawn': {
      const { best, flipGain } = plan(state, seat, state.held!.v, random);
      return best.gain >= flipGain ? { t: 'swap', i: best.i } : { t: 'discard' };
    }
    case 'flip':
      return { t: 'flip', i: plan(state, seat, null, random).flipAt };
    default:
      return null;
  }
}
