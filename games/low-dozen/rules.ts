import { type Card, type Ctx, last, type Rules, type Seat, shuffle } from '@tabletop/engine';
import { bot } from './bot.ts';

export interface Face extends Card {
  up: boolean;
}

export interface Player {
  /** Twelve places, three rows of four. A cleared place is null. */
  grid: (Face | null)[];
  scores: { points: number; doubled: boolean }[];
}

/** What happened last, for the log line and the highlight. */
export type Note =
  | { t: 'reveal' | 'draw' | 'discard'; seat: Seat; v: number; cells: number[] }
  | { t: 'take' | 'swap' | 'flip'; seat: Seat; v: number; out: number; cells: number[]; cleared: boolean };

export interface State {
  phase: 'reveal' | 'turn' | 'drawn' | 'flip' | 'paused' | 'over';
  round: number;
  current: Seat;
  starter: Seat | null;
  /** The player who has no face-down cards left and so ended the round. */
  ender: Seat | null;
  held: Face | null;
  deck: Face[];
  discard: Face[];
  players: Player[];
  note: Note | null;
}

export type Move =
  { t: 'reveal' | 'take' | 'swap' | 'flip'; i: number } | { t: 'draw' } | { t: 'discard' } | { t: 'next' };

export const column = (i: number) => [i % 4, (i % 4) + 4, (i % 4) + 8];
export const faceDown = (p: Player) => p.grid.filter((c) => c && !c.up).length;
export const showing = (p: Player) => p.grid.reduce((sum, c) => sum + (c?.up ? c.v! : 0), 0);
export const total = (p: Player) => p.scores.reduce((sum, s) => sum + s.points, 0);

export function fullDeck(): number[] {
  const deck: number[] = [];
  for (let v = -2; v <= 12; v++) {
    const copies = v === -2 ? 5 : v === 0 ? 15 : 10;
    for (let k = 0; k < copies; k++) deck.push(v);
  }
  return deck;
}

function dealRound(state: State, ctx: Ctx) {
  const deck = shuffle(
    fullDeck().map((v): Face => ({ v, up: false })),
    ctx,
  );
  for (const p of state.players) p.grid = deck.splice(0, 12);
  state.discard = [{ ...deck.pop()!, up: true }];
  state.deck = deck;
  state.round++;
  state.phase = 'reveal';
  state.current = 0;
  state.ender = null;
  state.held = null;
  state.note = null;
}

function show(card: Face, ctx: Ctx): number {
  const v = ctx.reveal(card);
  card.up = true;
  return v;
}

function draw(state: State, ctx: Ctx) {
  if (!state.deck.length) {
    const top = state.discard.pop()!;
    state.deck = shuffle(state.discard, ctx).map((c) => ({ ...c, up: false }));
    state.discard = [top];
  }
  const card = state.deck.pop()!;
  state.held = card;
  state.phase = 'drawn';
  ctx.step();
  const v = show(card, ctx);
  state.note = { t: 'draw', seat: state.current, v, cells: [] };
}

/** Puts a known card on the grid. The old card goes to the discard pile and is turned over there. */
function place(state: State, t: 'take' | 'swap', i: number, card: Face, ctx: Ctx) {
  const { grid } = state.players[state.current]!;
  const old = grid[i]!;
  grid[i] = card;
  state.discard.push(old);
  if (!old.up) {
    ctx.step();
    show(old, ctx);
  }
  state.note = { t, seat: state.current, v: card.v!, out: old.v!, cells: [i], cleared: false };
  endTurn(state, i, ctx);
}

/** Three equal face-up cards. */
function complete({ grid }: Player, i: number): boolean {
  const cards = column(i).map((k) => grid[k]);
  return cards.every((c) => c?.up && c.v === cards[0]!.v);
}

function clear(state: State, { grid }: Player, i: number) {
  for (const k of column(i)) {
    state.discard.push(grid[k]!);
    grid[k] = null;
  }
}

function endTurn(state: State, i: number, ctx: Ctx) {
  const p = state.players[state.current]!;
  if (complete(p, i)) {
    ctx.step();
    clear(state, p, i);
    if (state.note && 'cleared' in state.note) {
      state.note.cleared = true;
      state.note.cells = column(i);
    }
  }
  if (state.ender === null && faceDown(p) === 0) state.ender = state.current;
  state.current = (state.current + 1) % state.players.length;
  state.phase = 'turn';
  if (state.current === state.ender) finishRound(state, state.ender, ctx);
}

function finishRound(state: State, ender: Seat, ctx: Ctx) {
  ctx.step();
  for (const p of state.players) for (const c of p.grid) if (c && !c.up) show(c, ctx);
  // Turning over the last cards can complete a column too, and that one doesn't count either.
  ctx.step();
  for (const p of state.players) for (const i of [0, 1, 2, 3]) if (complete(p, i)) clear(state, p, i);
  const sums = state.players.map(showing);
  const beaten = sums.some((sum, seat) => seat !== ender && sum <= sums[ender]!);
  state.players.forEach((p, seat) => {
    const sum = sums[seat]!;
    const doubled = seat === ender && beaten && sum > 0;
    p.scores.push({ points: doubled ? sum * 2 : sum, doubled });
  });
  state.starter = ender;
  state.phase = state.players.some((p) => total(p) >= 100) ? 'over' : 'paused';
}

export const rules: Rules<State, Move> = {
  id: 'low-dozen',
  title: 'Low Dozen',
  version: 1,
  min: 2,
  max: 8,
  secret: false,
  options: [],

  setup(seats, _options, ctx) {
    const state: State = {
      phase: 'reveal',
      round: 0,
      current: 0,
      starter: null,
      ender: null,
      held: null,
      deck: [],
      discard: [],
      players: Array.from({ length: seats }, () => ({ grid: [], scores: [] })),
      note: null,
    };
    dealRound(state, ctx);
    return state;
  },

  turn(state) {
    if (state.phase === 'over') return [];
    if (state.phase === 'paused') return state.players.map((_, seat) => seat);
    // The round is over once it comes back to the player who ended it. The cards are being counted.
    return state.current === state.ender ? [] : [state.current];
  },

  moves(state, seat) {
    if (state.phase === 'over') return [];
    if (state.phase === 'paused') return [{ t: 'next' }];
    if (seat !== state.current) return [];
    const cells = (wanted: (c: Face) => boolean) =>
      state.players[seat]!.grid.flatMap((c, i) => (c && wanted(c) ? [i] : []));
    switch (state.phase) {
      case 'reveal':
        return cells((c) => !c.up).map((i) => ({ t: 'reveal', i }));
      case 'flip':
        return cells((c) => !c.up).map((i) => ({ t: 'flip', i }));
      case 'turn':
        return [{ t: 'draw' }, ...cells(() => true).map((i): Move => ({ t: 'take', i }))];
      case 'drawn': {
        const swaps = cells(() => true).map((i): Move => ({ t: 'swap', i }));
        // Discarding means turning a card over next, so it needs one that is still face down.
        return cells((c) => !c.up).length ? [{ t: 'discard' }, ...swaps] : swaps;
      }
    }
  },

  play(state, seat, move, ctx) {
    const p = state.players[seat]!;
    switch (move.t) {
      case 'next':
        dealRound(state, ctx);
        return;
      case 'reveal': {
        const v = show(p.grid[move.i]!, ctx);
        state.note = { t: 'reveal', seat, v, cells: [move.i] };
        if (faceDown(p) > 10) return;
        if (seat < state.players.length - 1) {
          state.current++;
          return;
        }
        if (state.starter === null) {
          const sums = state.players.map(showing);
          state.starter = sums.indexOf(Math.max(...sums));
        }
        state.current = state.starter;
        state.phase = 'turn';
        return;
      }
      case 'draw':
        draw(state, ctx);
        return;
      case 'discard': {
        const card = state.held!;
        state.discard.push(card);
        state.held = null;
        state.phase = 'flip';
        state.note = { t: 'discard', seat, v: card.v!, cells: [] };
        return;
      }
      case 'flip': {
        const v = show(p.grid[move.i]!, ctx);
        state.note = {
          t: 'flip',
          seat,
          v,
          out: last(state.discard).v!,
          cells: [move.i],
          cleared: false,
        };
        endTurn(state, move.i, ctx);
        return;
      }
      case 'take':
        place(state, 'take', move.i, state.discard.pop()!, ctx);
        return;
      case 'swap': {
        const card = state.held!;
        state.held = null;
        place(state, 'swap', move.i, card, ctx);
        return;
      }
    }
  },

  hide(state) {
    const seen = structuredClone(state);
    const veil = (c: Face | null) => {
      if (c && !c.up) c.v = null;
    };
    seen.deck.forEach(veil);
    seen.discard.forEach(veil);
    veil(seen.held);
    for (const p of seen.players) p.grid.forEach(veil);
    return seen;
  },

  bot,

  winners(state) {
    if (state.phase !== 'over') return null;
    const totals = state.players.map(total);
    const best = Math.min(...totals);
    return totals.flatMap((t, seat) => (t === best ? [seat] : []));
  },

  score(state) {
    const winners = rules.winners(state) ?? [];
    return {
      head: ['Player', ...state.players[0]!.scores.map((_, r) => String(r + 1)), 'Total'],
      rows: state.players
        .map((p, seat) => ({
          seat,
          cells: [...p.scores.map((s) => `${s.points}${s.doubled ? ' ×2' : ''}`), String(total(p))],
          win: winners.includes(seat),
        }))
        .sort((a, b) => total(state.players[a.seat]!) - total(state.players[b.seat]!)),
    };
  },
};
