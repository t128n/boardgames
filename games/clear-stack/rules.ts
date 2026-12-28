import { type Card, type Ctx, last, type Rules, type Seat, shuffle } from '@boardgames/engine';
import { bot } from './bot.ts';

/** An "any" card stands for whatever number is needed. */
export const ANY = 0;
const HAND = 5;

export interface StackCard extends Card {
  up: boolean;
}

export interface Player {
  /** The cards to get rid of. Only the last one is face up. */
  stack: StackCard[];
  hand: Card[];
  piles: Card[][];
}

export type Source = { from: 'stack' } | { from: 'hand' | 'pile'; i: number };

export type Note =
  | { t: 'build'; seat: Seat; source: Source; to: number; v: number; any: boolean; finished: boolean }
  | { t: 'aside'; seat: Seat; i: number; to: number; v: number }
  | { t: 'pass'; seat: Seat }
  | { t: 'stuck' };

export interface State {
  phase: 'play' | 'over';
  current: Seat;
  winner: Seat | null;
  /** Turns in a row without a card played. */
  idle: number;
  draw: Card[];
  /** Cards from finished piles, shuffled back in when the draw pile runs out. */
  done: Card[];
  build: Card[][];
  players: Player[];
  note: Note | null;
}

export type Move =
  { t: 'build'; source: Source; to: number } | { t: 'aside'; i: number; to: number } | { t: 'pass' };

export const fits = (card: Card, pile: Card[]) => card.v === ANY || card.v === pile.length + 1;

export function cardAt(p: Player, source: Source): Card | undefined {
  if (source.from === 'stack') return p.stack.at(-1);
  return source.from === 'hand' ? p.hand[source.i] : p.piles[source.i]!.at(-1);
}

function takeCard(p: Player, source: Source): Card {
  if (source.from === 'stack') return { v: p.stack.pop()!.v };
  return source.from === 'hand' ? p.hand.splice(source.i, 1)[0]! : p.piles[source.i]!.pop()!;
}

function fillHand(state: State, ctx: Ctx) {
  const { hand } = state.players[state.current]!;
  while (hand.length < HAND) {
    if (!state.draw.length) {
      if (!state.done.length) return;
      state.draw = shuffle(state.done, ctx);
      state.done = [];
    }
    const card = state.draw.pop()!;
    hand.push(card);
    ctx.reveal(card, state.current);
  }
}

function nextTurn(state: State, ctx: Ctx) {
  state.current = (state.current + 1) % state.players.length;
  if (state.idle <= state.players.length * 2) {
    fillHand(state, ctx);
    return;
  }
  const sizes = state.players.map((p) => p.stack.length);
  state.winner = sizes.indexOf(Math.min(...sizes));
  state.phase = 'over';
  state.note = { t: 'stuck' };
}

function build(state: State, seat: Seat, source: Source, to: number, ctx: Ctx) {
  const p = state.players[seat]!;
  const pile = state.build[to]!;
  const card = takeCard(p, source);
  ctx.reveal(card);
  pile.push(card);
  state.idle = 0;
  const finished = pile.length === 12;
  state.note = { t: 'build', seat, source, to, v: pile.length, any: card.v === ANY, finished };
  if (finished) {
    ctx.step();
    state.done.push(...pile);
    state.build[to] = [];
  }
  if (!p.stack.length) {
    state.phase = 'over';
    state.winner = seat;
    return;
  }
  const top = last(p.stack);
  if (!top.up) {
    ctx.step();
    ctx.reveal(top);
    top.up = true;
  }
  if (!p.hand.length) {
    ctx.step();
    fillHand(state, ctx);
  }
}

export const rules: Rules<State, Move> = {
  id: 'clear-stack',
  title: 'Clear Stack',
  version: 1,
  min: 2,
  max: 6,
  secret: true,
  options: [
    {
      id: 'stack',
      label: 'Stack size',
      initial: 10,
      choices: [
        { value: 10, label: '10 cards, quick' },
        { value: 20, label: '20 cards' },
        { value: 30, label: '30 cards, long' },
      ],
    },
  ],

  setup(seats, options, ctx) {
    const deck: Card[] = [];
    for (let v = 1; v <= 12; v++) for (let k = 0; k < 12; k++) deck.push({ v });
    for (let k = 0; k < 18; k++) deck.push({ v: ANY });
    shuffle(deck, ctx);
    const size = seats > 4 ? Math.min(options.stack!, 20) : options.stack!;
    const state: State = {
      phase: 'play',
      current: ctx.random(seats),
      winner: null,
      idle: 0,
      draw: deck,
      done: [],
      build: [[], [], [], []],
      players: Array.from({ length: seats }, () => ({
        stack: deck.splice(0, size).map((c, i) => ({ ...c, up: i === size - 1 })),
        hand: [],
        piles: [[], [], [], []],
      })),
      note: null,
    };
    fillHand(state, ctx);
    return state;
  },

  turn: (state) => (state.phase === 'over' ? [] : [state.current]),

  moves(state, seat) {
    if (state.phase === 'over' || seat !== state.current) return [];
    const p = state.players[seat]!;
    const sources: Source[] = [
      { from: 'stack' },
      ...p.hand.map((_, i): Source => ({ from: 'hand', i })),
      ...p.piles.map((_, i): Source => ({ from: 'pile', i })),
    ];
    const builds = sources.flatMap((source) => {
      const card = cardAt(p, source);
      if (!card) return [];
      return state.build.flatMap((pile, to): Move[] =>
        fits(card, pile) ? [{ t: 'build', source, to }] : [],
      );
    });
    if (!p.hand.length) return [...builds, { t: 'pass' }];
    const asides = p.hand.flatMap((_, i) => p.piles.map((_, to): Move => ({ t: 'aside', i, to })));
    return [...builds, ...asides];
  },

  play(state, seat, move, ctx) {
    const p = state.players[seat]!;
    switch (move.t) {
      case 'build':
        build(state, seat, move.source, move.to, ctx);
        return;
      case 'aside': {
        const card = p.hand.splice(move.i, 1)[0]!;
        const v = ctx.reveal(card);
        p.piles[move.to]!.push(card);
        state.idle = 0;
        state.note = { t: 'aside', seat, i: move.i, to: move.to, v };
        nextTurn(state, ctx);
        return;
      }
      case 'pass':
        state.idle++;
        state.note = { t: 'pass', seat };
        nextTurn(state, ctx);
        return;
    }
  },

  hide(state, seat) {
    const seen = structuredClone(state);
    const veil = (c: Card) => {
      c.v = null;
    };
    seen.draw.forEach(veil);
    seen.players.forEach((p, i) => {
      p.stack.filter((c) => !c.up).forEach(veil);
      if (i !== seat) p.hand.forEach(veil);
    });
    return seen;
  },

  bot,

  winners: (state) => (state.winner === null ? null : [state.winner]),

  score: (state) => ({
    head: ['Player', 'Cards left'],
    rows: state.players
      .map((p, seat) => ({ seat, cells: [String(p.stack.length)], win: state.winner === seat }))
      .sort((a, b) => state.players[a.seat]!.stack.length - state.players[b.seat]!.stack.length),
  }),
};
