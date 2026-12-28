import { type Ctx, last, type Rules, type Seat } from '@boardgames/engine';
import { bot } from './bot.ts';

export const ROWS = ['Coral', 'Violet', 'Teal', 'Ochre'];

export interface Player {
  /** The marked positions, 0 to 10, in each of the four rows. */
  rows: number[][];
  /** Rows this player closed, which gives one bonus mark. */
  lock: boolean[];
  misses: number;
  done: boolean;
  /** Marked something since the last roll. */
  used: boolean;
}

export type Note =
  | { t: 'roll'; seat: Seat; sum: number }
  | { t: 'mark' | 'close'; seat: Seat; row: number; i: number }
  | { t: 'miss'; seat: Seat };

export interface State {
  phase: 'roll' | 'white' | 'color' | 'over';
  current: Seat;
  rolls: number;
  dice: { white: [number, number]; color: [number, number, number, number] } | null;
  locked: boolean[];
  /** Rows closed in this phase. They lock for everyone once the phase ends. */
  closing: number[];
  players: Player[];
  note: Note | null;
}

export type Move = { t: 'roll' } | { t: 'skip' } | { t: 'mark'; row: number; i: number };

/** Two rows count up from 2, two count down from 12. */
export const numberAt = (row: number, i: number) => (row % 2 ? 12 - i : i + 2);
const positionOf = (row: number, n: number) => (row % 2 ? 12 - n : n - 2);

export const marks = (p: Player, row: number) => p.rows[row]!.length + (p.lock[row] ? 1 : 0);
export const points = (p: Player) =>
  p.rows.reduce((sum, _, row) => sum + (marks(p, row) * (marks(p, row) + 1)) / 2, 0) - 5 * p.misses;

/** Every cell this player may mark right now. */
export function choices(state: State, seat: Seat): { t: 'mark'; row: number; i: number }[] {
  const p = state.players[seat]!;
  const { dice, phase } = state;
  if (!dice || p.done || (phase !== 'white' && phase !== 'color')) return [];
  if (phase === 'color' && seat !== state.current) return [];
  const [a, b] = dice.white;
  return ROWS.flatMap((_, row) => {
    if (state.locked[row] || p.lock[row]) return [];
    const c = dice.color[row]!;
    const sums = new Set(phase === 'white' ? [a + b] : [a + c, b + c]);
    const marked = p.rows[row]!;
    return [...sums]
      .map((n) => positionOf(row, n))
      .filter((i) => (!marked.length || i > last(marked)) && (i < 10 || marked.length >= 5))
      .map((i) => ({ t: 'mark' as const, row, i }));
  });
}

/** Locks closed rows for everyone. Returns true when that ends the game. */
function closeRows(state: State): boolean {
  for (const row of state.closing) state.locked[row] = true;
  state.closing = [];
  const over = state.locked.filter(Boolean).length >= 2 || state.players.some((p) => p.misses >= 4);
  if (over) state.phase = 'over';
  return over;
}

/** Moves on once everyone who may act has acted. */
function settle(state: State) {
  const roller = state.players[state.current]!;
  if (state.phase === 'white') {
    if (state.players.some((p) => !p.done) || closeRows(state)) return;
    state.phase = 'color';
    roller.done = false;
    if (!choices(state, state.current).length) roller.done = true;
  }
  if (!roller.done) return;
  if (!roller.used) {
    roller.misses++;
    state.note = { t: 'miss', seat: state.current };
  }
  if (closeRows(state)) return;
  state.current = (state.current + 1) % state.players.length;
  state.phase = 'roll';
}

function roll(state: State, seat: Seat, ctx: Ctx) {
  const die = () => 1 + ctx.random(6);
  const white: [number, number] = [die(), die()];
  state.dice = { white, color: [die(), die(), die(), die()] };
  state.rolls++;
  state.phase = 'white';
  state.note = { t: 'roll', seat, sum: white[0] + white[1] };
  for (const p of state.players) {
    p.done = false;
    p.used = false;
  }
  state.players.forEach((p, i) => {
    p.done = !choices(state, i).length;
  });
  ctx.step();
  settle(state);
}

export const rules: Rules<State, Move> = {
  id: 'long-rows',
  title: 'Long Rows',
  version: 1,
  min: 2,
  max: 6,
  secret: false,
  options: [],

  setup: (seats, _options, ctx) => ({
    phase: 'roll',
    current: ctx.random(seats),
    rolls: 0,
    dice: null,
    locked: [false, false, false, false],
    closing: [],
    players: Array.from({ length: seats }, () => ({
      rows: [[], [], [], []],
      lock: [false, false, false, false],
      misses: 0,
      done: false,
      used: false,
    })),
    note: null,
  }),

  turn(state) {
    if (state.phase === 'over') return [];
    if (state.phase !== 'white') return [state.current];
    return state.players.flatMap((p, seat) => (p.done ? [] : [seat]));
  },

  moves(state, seat) {
    if (!rules.turn(state).includes(seat)) return [];
    return state.phase === 'roll' ? [{ t: 'roll' }] : [{ t: 'skip' }, ...choices(state, seat)];
  },

  play(state, seat, move, ctx) {
    if (move.t === 'roll') {
      roll(state, seat, ctx);
      return;
    }
    const p = state.players[seat]!;
    p.done = true;
    if (move.t === 'mark') {
      p.rows[move.row]!.push(move.i);
      p.used = true;
      const closes = move.i === 10;
      if (closes) {
        p.lock[move.row] = true;
        state.closing.push(move.row);
      }
      state.note = { t: closes ? 'close' : 'mark', seat, row: move.row, i: move.i };
    }
    settle(state);
  },

  hide: (state) => structuredClone(state),

  bot,

  winners(state) {
    if (state.phase !== 'over') return null;
    const all = state.players.map(points);
    const best = Math.max(...all);
    return all.flatMap((n, seat) => (n === best ? [seat] : []));
  },

  score(state) {
    const winners = rules.winners(state) ?? [];
    return {
      head: ['Player', ...ROWS, 'Misses', 'Points'],
      rows: state.players
        .map((p, seat) => ({
          seat,
          cells: [
            ...p.rows.map((_, row) => String((marks(p, row) * (marks(p, row) + 1)) / 2)),
            p.misses ? String(-5 * p.misses) : '0',
            String(points(p)),
          ],
          win: winners.includes(seat),
        }))
        .sort((a, b) => points(state.players[b.seat]!) - points(state.players[a.seat]!)),
    };
  },
};
