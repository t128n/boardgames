export type Seat = number;

/** `v` is null when this viewer may not know the value. */
export interface Card {
  v: number | null;
}

export type Random = () => number;

export interface Ctx {
  /**
   * Shows a card to one seat, or to everyone, and returns its value.
   * A guest who cannot know it yet stops here and waits for the host.
   */
  reveal(card: Card, to?: Seat): number;
  /** A whole number from 0 up to, not including, `below`. */
  random(below: number): number;
  /** Marks everything so far as one visible step, such as "card lands" before "column clears". */
  step(): void;
}

export interface Option {
  id: string;
  label: string;
  initial: number;
  choices: { value: number; label: string }[];
}
export type Options = Record<string, number>;

export interface ScoreTable {
  head: string[];
  /** Best first. */
  rows: { seat: Seat; cells: string[]; win: boolean }[];
}

/**
 * One game. The same rules run on every phone.
 *
 * Store whether a card is face up on the card itself. If `hide` worked it out from a position, a card could
 * show one step early. `checkRules` in ./testing catches that.
 */
export interface Rules<State, Move> {
  id: string;
  title: string;
  /** Raise this when saved games or guests on the previous version can no longer be understood. */
  version: number;
  min: number;
  max: number;
  /** True when players hold cards the others may not see, so a shared phone has to be passed on. */
  secret: boolean;
  options: Option[];
  setup(seats: number, options: Options, ctx: Ctx): State;
  /** Who may act now. Can be several. */
  turn(state: State): Seat[];
  /** Every legal move for this seat. Buttons, computer players and the host's check all use this list. */
  moves(state: State, seat: Seat): Move[];
  /** Changes `state`. Only called with a move from `moves`. */
  play(state: State, seat: Seat, move: Move, ctx: Ctx): void;
  /** What one seat may know. Same shape, with unseen values set to null. */
  hide(state: State, seat: Seat): State;
  /** Gets the hidden version of the state. Null leaves the move to the people at the table. */
  bot(state: State, seat: Seat, random: Random): Move | null;
  /** Null while the game is still going. */
  winners(state: State): Seat[] | null;
  score(state: State): ScoreTable;
}

export function last<T>(list: readonly T[]): T {
  return list[list.length - 1]!;
}

/** Compares plain game data. Both sides must have been built with the same key order. */
export function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A repeatable random source (mulberry32). */
export function seeded(seed: number): Random {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(list: T[], ctx: Ctx): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = ctx.random(i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

export function initialOptions(rules: Pick<Rules<never, never>, 'options'>): Options {
  return Object.fromEntries(rules.options.map((o) => [o.id, o.initial]));
}

class Unknown extends Error {}

export type Knowledge = { all: Random } | { only: Seat };

export interface Run<State> {
  /** The state after each visible step. */
  steps: State[];
  /** False when a guest stopped at something only the host knows. */
  done: boolean;
}

function context(who: Knowledge, step: () => void): Ctx {
  return {
    reveal(card, to) {
      if (card.v !== null) return card.v;
      if ('only' in who && to !== undefined && to !== who.only) return Number.NaN;
      throw new Unknown('This value is only known to the host');
    },
    random(below) {
      if ('only' in who) throw new Unknown('Only the host draws random numbers');
      return Math.floor(who.all() * below);
    },
    step,
  };
}

export function deal<State>(
  rules: Rules<State, never>,
  seats: number,
  options: Options,
  random: Random,
): State {
  return rules.setup(
    seats,
    options,
    context({ all: random }, () => {}),
  );
}

/** Plays one legal move. The host knows everything; a guest gets as far as it can on its own. */
export function run<State, Move>(
  rules: Rules<State, Move>,
  from: State,
  seat: Seat,
  move: Move,
  who: Knowledge,
): Run<State> {
  const state = structuredClone(from);
  const steps: State[] = [];
  const ctx = context(who, () => steps.push(structuredClone(state)));
  try {
    rules.play(state, seat, move, ctx);
  } catch (error) {
    if (error instanceof Unknown && 'only' in who) return { steps, done: false };
    throw error;
  }
  steps.push(state);
  return { steps, done: true };
}
