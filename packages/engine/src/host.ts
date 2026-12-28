import type { Person } from './protocol.ts';
import { deal, last, type Options, type Random, type Rules, run, type Seat, same } from './rules.ts';

export interface Member {
  name: string;
  bot: boolean;
  /** Set for a player on another phone. */
  token: string | null;
  away: boolean;
  /** The computer is filling in for a player who lost the connection. */
  sub: boolean;
  wins: number;
  /** The number of this member's latest move that has been dealt with. */
  ack: number;
  /** Goes up when this member's turn comes, and whenever moves already on their way must not count any more. */
  turn: number;
}

export function member(name: string, more: Partial<Member> = {}): Member {
  return { name, bot: false, token: null, away: false, sub: false, wins: 0, ack: 0, turn: 0, ...more };
}

export function publicly(m: Member): Person {
  return { name: m.name, kind: m.bot ? 'bot' : m.token ? 'guest' : 'here', away: m.away, wins: m.wins };
}

export interface Table<State> {
  members: Member[];
  options: Options;
  state: State;
}

/** The real game. Knows every card and decides which moves count. */
export class HostGame<State, Move> {
  private readonly rules: Rules<State, Move>;
  private readonly random: Random;
  readonly table: Table<State>;

  constructor(rules: Rules<State, Move>, random: Random, table: Table<State>) {
    this.rules = rules;
    this.random = random;
    this.table = table;
  }

  static start<State, Move>(
    rules: Rules<State, Move>,
    random: Random,
    members: Member[],
    options: Options,
  ): HostGame<State, Move> {
    const state = deal(rules as Rules<State, never>, members.length, options, random);
    return new HostGame(rules, random, { members, options, state });
  }

  see(seat: Seat): State {
    return this.rules.hide(this.table.state, seat);
  }

  /** Returns the visible steps, or null when the move is not legal right now. */
  play(seat: Seat, move: unknown): State[] | null {
    const legal = this.rules.moves(this.table.state, seat).find((m) => same(m, move));
    if (legal === undefined) return null;
    const before = this.rules.turn(this.table.state);
    const { steps } = run(this.rules, this.table.state, seat, legal, { all: this.random });
    this.table.state = last(steps);
    for (const next of this.rules.turn(this.table.state)) {
      if (!before.includes(next)) this.table.members[next]!.turn++;
    }
    for (const winner of this.rules.winners(this.table.state) ?? []) this.table.members[winner]!.wins++;
    return steps;
  }

  again() {
    const { members, options } = this.table;
    this.table.state = deal(this.rules as Rules<State, never>, members.length, options, this.random);
    for (const m of members) m.turn++;
  }
}
