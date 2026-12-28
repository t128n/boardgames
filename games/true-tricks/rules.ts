import { type Card, type Ctx, last, type Rules, type Seat, shuffle } from '@boardgames/engine';
import { bot } from './bot.ts';

export const SUITS = ['Sun', 'Moon', 'Leaf', 'Flame'];
export const CROWN = 14;
export const BLANK = 0;

/** `s` is the suit, or -1 for a crown or a blank. Hidden cards have neither. */
export interface TrickCard extends Card {
  s: number | null;
}

export interface Player {
  hand: TrickCard[];
  bid: number | null;
  won: number;
  score: number;
  /** Points per finished round. */
  history: number[];
}

export type Note =
  | { t: 'deal' | 'bid' | 'trump' | 'taken'; seat: Seat; n: number }
  | { t: 'play'; seat: Seat; card: TrickCard };

export interface State {
  phase: 'trump' | 'bid' | 'play' | 'paused' | 'over';
  round: number;
  rounds: number;
  dealer: Seat;
  current: Seat;
  trump: number | null;
  /** The card turned over to choose trump. */
  turned: TrickCard | null;
  trick: { seat: Seat; card: TrickCard }[];
  players: Player[];
  note: Note;
}

export type Move = { t: 'next' } | { t: 'trump' | 'bid'; n: number } | { t: 'play'; i: number };

export const special = (c: TrickCard) => c.s === -1;

/** The suit to follow, or null while anything goes. */
export function ledSuit(trick: State['trick']): number | null {
  const first = trick.find((t) => t.card.v !== BLANK);
  return first && first.card.v !== CROWN ? first.card.s : null;
}

/** Where in the hand the playable cards are. */
export function playable(state: State, seat: Seat): number[] {
  const { hand } = state.players[seat]!;
  const led = ledSuit(state.trick);
  const mustFollow = led !== null && hand.some((c) => c.s === led);
  return hand.flatMap((c, i) => (!mustFollow || c.s === led || special(c) ? [i] : []));
}

/** The position in the trick of the card that is winning it. */
export function winning(trick: State['trick'], trump: number | null): number {
  const led = ledSuit(trick);
  const strength = ({ s, v }: TrickCard) => {
    if (v === CROWN) return 100;
    if (v === BLANK) return -1;
    return s === trump ? 40 + v! : s === led ? v! : 0;
  };
  let best = 0;
  trick.forEach((t, i) => {
    if (strength(t.card) > strength(trick[best]!.card)) best = i;
  });
  return best;
}

function dealRound(state: State, ctx: Ctx) {
  const deck: TrickCard[] = [];
  for (let s = 0; s < 4; s++) {
    for (let v = 1; v <= 13; v++) deck.push({ s, v });
    deck.push({ s: -1, v: CROWN }, { s: -1, v: BLANK });
  }
  shuffle(deck, ctx);
  state.round++;
  for (const p of state.players) {
    p.hand = deck.splice(0, state.round).sort((a, b) => a.s! - b.s! || a.v! - b.v!);
    p.bid = null;
    p.won = 0;
  }
  state.trick = [];
  state.turned = deck[0] ?? null;
  state.trump = state.turned && !special(state.turned) ? state.turned.s : null;
  const dealerChooses = state.turned?.v === CROWN;
  state.phase = dealerChooses ? 'trump' : 'bid';
  state.current = dealerChooses ? state.dealer : (state.dealer + 1) % state.players.length;
  state.note = { t: 'deal', seat: state.dealer, n: state.round };
}

function playCard(state: State, seat: Seat, i: number, ctx: Ctx) {
  const card = state.players[seat]!.hand.splice(i, 1)[0]!;
  ctx.reveal(card);
  state.trick.push({ seat, card });
  state.note = { t: 'play', seat, card };
  state.current = (seat + 1) % state.players.length;
  if (state.trick.length < state.players.length) return;

  ctx.step();
  const taker = state.trick[winning(state.trick, state.trump)]!.seat;
  state.players[taker]!.won++;
  state.trick = [];
  state.current = taker;
  state.note = { t: 'taken', seat: taker, n: state.players[taker]!.won };
  if (state.players.some((p) => p.hand.length)) return;

  for (const p of state.players) {
    const points = p.bid === p.won ? 20 + 10 * p.won : -10 * Math.abs(p.bid! - p.won);
    p.score += points;
    p.history.push(points);
  }
  state.phase = state.round >= state.rounds ? 'over' : 'paused';
}

export const rules: Rules<State, Move> = {
  id: 'true-tricks',
  title: 'True Tricks',
  version: 1,
  min: 3,
  max: 6,
  secret: true,
  options: [
    {
      id: 'rounds',
      label: 'Length',
      initial: 7,
      choices: [
        { value: 5, label: '5 rounds, quick' },
        { value: 7, label: '7 rounds' },
        { value: 10, label: '10 rounds' },
        { value: 0, label: 'All rounds, long' },
      ],
    },
  ],

  setup(seats, options, ctx) {
    const most = 60 / seats;
    const dealer = ctx.random(seats);
    const state: State = {
      phase: 'bid',
      round: 0,
      rounds: options.rounds ? Math.min(options.rounds, most) : most,
      dealer,
      current: 0,
      trump: null,
      turned: null,
      trick: [],
      players: Array.from({ length: seats }, () => ({ hand: [], bid: null, won: 0, score: 0, history: [] })),
      note: { t: 'deal', seat: dealer, n: 1 },
    };
    dealRound(state, ctx);
    return state;
  },

  turn(state) {
    if (state.phase === 'over') return [];
    return state.phase === 'paused' ? state.players.map((_, seat) => seat) : [state.current];
  },

  moves(state, seat) {
    if (state.phase === 'paused') return [{ t: 'next' }];
    if (state.phase === 'over' || seat !== state.current) return [];
    switch (state.phase) {
      case 'trump':
        return SUITS.map((_, n) => ({ t: 'trump', n }));
      case 'bid':
        return Array.from({ length: state.round + 1 }, (_, n) => ({ t: 'bid', n }));
      case 'play':
        return playable(state, seat).map((i) => ({ t: 'play', i }));
    }
  },

  play(state, seat, move, ctx) {
    const seats = state.players.length;
    switch (move.t) {
      case 'next':
        state.dealer = (state.dealer + 1) % seats;
        dealRound(state, ctx);
        return;
      case 'trump':
        state.trump = move.n;
        state.phase = 'bid';
        state.current = (state.dealer + 1) % seats;
        state.note = { t: 'trump', seat, n: move.n };
        return;
      case 'bid':
        state.players[seat]!.bid = move.n;
        state.note = { t: 'bid', seat, n: move.n };
        state.current = (seat + 1) % seats;
        if (state.players.every((p) => p.bid !== null)) state.phase = 'play';
        return;
      case 'play':
        playCard(state, seat, move.i, ctx);
        return;
    }
  },

  hide(state, seat) {
    const seen = structuredClone(state);
    seen.players.forEach((p, i) => {
      if (i !== seat) p.hand = p.hand.map(() => ({ s: null, v: null }));
    });
    return seen;
  },

  bot,

  winners(state) {
    if (state.phase !== 'over') return null;
    const best = Math.max(...state.players.map((p) => p.score));
    return state.players.flatMap((p, seat) => (p.score === best ? [seat] : []));
  },

  score(state) {
    const winners = rules.winners(state) ?? [];
    const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
    return {
      head: ['Player', 'Bid', 'Won', 'Round', 'Total'],
      rows: state.players
        .map((p, seat) => ({
          seat,
          cells: [
            p.bid === null ? '–' : String(p.bid),
            String(p.won),
            p.history.length ? signed(last(p.history)) : '–',
            String(p.score),
          ],
          win: winners.includes(seat),
        }))
        .sort((a, b) => state.players[b.seat]!.score - state.players[a.seat]!.score),
    };
  },
};
