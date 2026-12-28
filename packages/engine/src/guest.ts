import type { Numbered } from './protocol.ts';
import { last, type Rules, run, type Seat, same } from './rules.ts';

interface Pending<Move> extends Numbered<Move> {
  /** How many of its steps are already on screen. */
  shown: number;
}

export interface Update<State> {
  /** Steps to play, oldest first. */
  steps: State[];
  /** Show the last step straight away, without playing it. */
  jump: boolean;
}

/**
 * The game as one guest knows it: the host's latest word, with this guest's unanswered moves played on top.
 * Has no timers and no connection, so tests can drive it directly.
 */
export class GuestGame<State, Move> {
  private readonly rules: Rules<State, Move>;
  private seat: Seat = 0;
  private confirmed: State | null = null;
  private pending: Pending<Move>[] = [];
  private count = 0;
  private turn = 0;
  /** The confirmed state plus the pending moves. */
  current: State | null = null;
  /** A pending move needs something only the host knows. */
  waiting = false;

  constructor(rules: Rules<State, Move>) {
    this.rules = rules;
  }

  get unanswered(): Numbered<Move>[] {
    return this.pending.map(({ n, turn, move }) => ({ n, turn, move }));
  }

  moves(): Move[] {
    return this.current && !this.waiting ? this.rules.moves(this.current, this.seat) : [];
  }

  act(move: Move): { message: Numbered<Move>; update: Update<State> } {
    const { steps, done } = run(this.rules, this.current!, this.seat, move, { only: this.seat });
    this.count++;
    const message = { n: this.count, turn: this.turn, move };
    this.pending.push({ ...message, shown: steps.length });
    this.current = steps.at(-1) ?? this.current;
    this.waiting = !done;
    return { message, update: { steps, jump: false } };
  }

  hear(news: { seat: Seat; ack: number; turn: number; by: Seat | null; steps: State[] }): Update<State> {
    this.seat = news.seat;
    this.turn = news.turn;
    this.count = Math.max(this.count, news.ack); // this page may have been reloaded
    this.confirmed = last(news.steps);
    const before = this.current;
    const first = this.pending[0];
    const answersFirst = first !== undefined && news.by === news.seat && news.ack === first.n;
    this.pending = this.pending.filter((p) => p.n > news.ack);
    this.replay();
    if (news.by === null || !before) return { steps: [this.current!], jump: true };
    if (this.pending.length) return { steps: same(before, this.current) ? [] : [this.current!], jump: false };
    if (!answersFirst) return { steps: news.steps, jump: false };
    const rest = news.steps.slice(first.shown);
    if (rest.length) return { steps: rest, jump: false };
    return same(before, this.current) ? { steps: [], jump: false } : { steps: [this.current!], jump: true };
  }

  private replay() {
    let state = this.confirmed!;
    this.waiting = false;
    for (const p of this.pending) {
      // The host will refuse a move from an earlier turn, or one that is no longer legal.
      if (p.turn !== this.turn) continue;
      if (!this.rules.moves(state, this.seat).some((m) => same(m, p.move))) continue;
      const { steps, done } = run(this.rules, state, this.seat, p.move, { only: this.seat });
      p.shown = steps.length;
      state = steps.at(-1) ?? state;
      this.waiting = !done;
      if (!done) break;
    }
    this.current = state;
  }
}
