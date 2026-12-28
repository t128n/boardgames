import { last, type Seat } from '@boardgames/engine';
import { BLANK, CROWN, type Move, playable, type State, special, type TrickCard, winning } from './rules.ts';

const PLAIN_ODDS = [0, 0, 0, 0, 0, 0, 0, 0.02, 0.05, 0.09, 0.16, 0.27, 0.42, 0.6];

/** Rough odds that a card takes a trick. */
function chance({ s, v }: TrickCard, state: State): number {
  if (v === CROWN) return 0.95;
  if (v === BLANK) return 0.01;
  const shortRound = Math.max(0, 1 - state.round / 8) * 0.22;
  if (s === state.trump) return Math.min(0.95, 0.24 + v! * 0.052 + shortRound);
  const base = (PLAIN_ODDS[v!]! * (5.4 - state.players.length * 0.45)) / 3.6;
  return Math.min(0.8, base + shortRound * (v! / 13));
}

function choosePlay(state: State, seat: Seat): number {
  const p = state.players[seat]!;
  const wanted = p.bid! - p.won;
  const odds = (i: number) => chance(p.hand[i]!, state);
  const power = (i: number) => {
    const { s, v } = p.hand[i]!;
    return v === CROWN ? 100 : v === BLANK ? -1 : (s === state.trump ? 40 : 0) + v!;
  };
  const weakestFirst = playable(state, seat).sort((a, b) => power(a) - power(b));
  const strongest = last(weakestFirst);
  const wins = (i: number) =>
    winning([...state.trick, { seat, card: p.hand[i]! }], state.trump) === state.trick.length;
  const winners = weakestFirst.filter(wins);
  const losers = weakestFirst.filter((i) => !wins(i));
  const leading = state.trick.length === 0;
  const lastToPlay = state.trick.length === state.players.length - 1;
  const needsAll = wanted >= p.hand.length;

  if (wanted <= 0) {
    if (leading) return weakestFirst[0]!;
    if (losers.length) return last(losers);
    return lastToPlay ? last(winners) : winners[0]!;
  }
  if (leading) {
    if (needsAll || odds(strongest) > 0.5) return strongest;
    return weakestFirst[Math.floor(weakestFirst.length / 2)]!;
  }
  if (!winners.length) return weakestFirst[0]!;
  if (lastToPlay) return winners[0]!;
  return needsAll || odds(last(winners)) > 0.35 ? last(winners) : (losers[0] ?? winners[0]!);
}

export function bot(state: State, seat: Seat): Move | null {
  const { hand } = state.players[seat]!;
  switch (state.phase) {
    case 'trump': {
      const weight = [0, 0, 0, 0];
      for (const c of hand) if (!special(c)) weight[c.s!]! += 4 + c.v! / 2;
      return { t: 'trump', n: weight.indexOf(Math.max(...weight)) };
    }
    case 'bid': {
      const expected = hand.reduce((sum, c) => sum + chance(c, state), 0);
      return { t: 'bid', n: Math.max(0, Math.min(state.round, Math.round(expected))) };
    }
    case 'play':
      return { t: 'play', i: choosePlay(state, seat) };
    default:
      return null;
  }
}
