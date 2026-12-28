import { type Card, last, type Seat } from '@boardgames/engine';
import { ANY, type Move, type Source, type State } from './rules.ts';

/** The first card of the shortest way to make room for the stack card, saving any cards. */
function towardsStackCard(state: State, seat: Seat, goal: number): Move | null {
  const p = state.players[seat]!;
  let best: { cost: number; move: Move } | null = null;
  state.build.forEach((pile, to) => {
    const need = pile.length + 1;
    if (need > goal) return;
    const hand: (Card | null)[] = [...p.hand];
    const piles = p.piles.map((q) => [...q]);
    const steps: Source[] = [];
    let anyUsed = 0;
    const fromPile = (v: number) => {
      const i = piles.findIndex((q) => q.at(-1)?.v === v);
      if (i < 0) return false;
      piles[i]!.pop();
      steps.push({ from: 'pile', i });
      return true;
    };
    const fromHand = (v: number) => {
      const i = hand.findIndex((c) => c?.v === v);
      if (i < 0) return false;
      hand[i] = null;
      steps.push({ from: 'hand', i });
      return true;
    };
    for (let v = need; v < goal; v++) {
      if (fromPile(v) || fromHand(v)) continue;
      if (!fromHand(ANY) && !fromPile(ANY)) return;
      anyUsed++;
    }
    const cost = anyUsed * 3 + steps.length;
    if (steps[0] && (!best || cost < best.cost)) best = { cost, move: { t: 'build', source: steps[0], to } };
  });
  return (best as { move: Move } | null)?.move ?? null;
}

/** Keeps piles counting down, and any cards in hand. */
function setAside(state: State, seat: Seat): Move {
  const p = state.players[seat]!;
  let best = { rating: Number.NEGATIVE_INFINITY, i: 0, to: 0 };
  p.hand.forEach((card, i) => {
    const v = card.v!;
    p.piles.forEach((pile, to) => {
      const top = pile.at(-1)?.v ?? null;
      let rating = v * 0.2;
      if (top === null) rating += 6;
      else if (top === v) rating += 14;
      else if (top === v + 1) rating += 12;
      else if (top > v) rating += 5 - (top - v) * 0.3;
      else rating -= (v - top) * 0.5 + pile.length * 0.2;
      if (v === ANY) rating -= 60;
      if (top === ANY) rating -= 20;
      if (rating > best.rating) best = { rating, i, to };
    });
  });
  return { t: 'aside', i: best.i, to: best.to };
}

export function bot(state: State, seat: Seat): Move | null {
  if (state.phase === 'over') return null;
  const p = state.players[seat]!;
  const rival = last(state.players[(seat + 1) % state.players.length]!.stack).v;
  const goal = last(p.stack).v!;
  const needs = state.build.map((pile) => pile.length + 1);
  if (goal === ANY) return { t: 'build', source: { from: 'stack' }, to: needs.indexOf(Math.max(...needs)) };
  const direct = needs.indexOf(goal);
  if (direct >= 0) return { t: 'build', source: { from: 'stack' }, to: direct };
  const helpful = towardsStackCard(state, seat, goal);
  if (helpful) return helpful;
  // Play spare cards to draw more, unless that would hand the next player their number.
  for (const [i, card] of p.hand.entries()) {
    const to = needs.indexOf(card.v!);
    if (card.v !== ANY && to >= 0 && card.v! + 1 !== rival)
      return { t: 'build', source: { from: 'hand', i }, to };
  }
  if (p.hand.length === 1 && p.hand[0]!.v === ANY) {
    const to = needs.findIndex((n) => n + 1 !== rival);
    if (to >= 0) return { t: 'build', source: { from: 'hand', i: 0 }, to };
  }
  return p.hand.length ? setAside(state, seat) : { t: 'pass' };
}
