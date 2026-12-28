import type { Options, Seat } from './rules.ts';

/** What everyone may know about the player on a seat. */
export interface Person {
  name: string;
  kind: 'here' | 'guest' | 'bot';
  away: boolean;
  /** Games won since the players sat down. */
  wins: number;
}

export interface Numbered<Move> {
  n: number;
  /**
   * Which of this seat's turns the move was meant for. A move that arrives late could still be legal, but in
   * another turn it is not what the player wanted.
   */
  turn: number;
  move: Move;
}

export type ToHost<Move> =
  | { t: 'hello'; version: string; token: string; name: string }
  | ({ t: 'move' } & Numbered<Move>)
  | { t: 'again' }
  | { t: 'leave' };

export type ToGuest<State> =
  | { t: 'lobby'; people: Person[]; options: Options }
  | {
      t: 'state';
      seat: Seat;
      people: Person[];
      /** The number of this guest's latest move that the host has dealt with. */
      ack: number;
      /** Which of this guest's turns it is. Goes into every move. */
      turn: number;
      /** Whose move this shows, or null when it only brings the guest up to date. */
      by: Seat | null;
      steps: State[];
    }
  | { t: 'people'; people: Person[] }
  | { t: 'no'; why: 'full' | 'started' | 'version' | 'removed' | 'elsewhere' }
  | { t: 'bye' };

/** One connection between two phones. Messages arrive in order or the link closes. */
export interface Link {
  send(message: unknown): void;
  close(): void;
  listen(on: { message(message: unknown): void; closed(): void }): void;
}

export type Problem = 'no-such-game' | 'no-network' | 'unsupported' | 'slow';

export interface Network {
  host(room: string, on: HostEvents): { close(): void };
  /** Keeps connecting, and connects again after a loss, until closed. */
  join(room: string, on: JoinEvents): { close(): void };
}

export interface HostEvents {
  arrive(link: Link): void;
  status(up: boolean, problem: Problem | null): void;
  /** The room name is in use, maybe still by this phone. Keeps trying until closed. */
  taken(): void;
}

export interface JoinEvents {
  connected(link: Link): void;
  lost(): void;
  problem(problem: Problem): void;
}

type Json = { [key: string]: unknown };

export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Checks a message from a guest. The move itself is checked against the list of legal moves. */
export function readToHost(value: unknown): ToHost<unknown> | null {
  if (!isObject(value)) return null;
  switch (value.t) {
    case 'hello': {
      const { version, token, name } = value;
      if (typeof version !== 'string' || typeof token !== 'string' || typeof name !== 'string') return null;
      return token ? { t: 'hello', version, token: token.slice(0, 40), name: cleanName(name) } : null;
    }
    case 'move':
      return Number.isSafeInteger(value.n) && Number.isSafeInteger(value.turn)
        ? { t: 'move', n: value.n as number, turn: value.turn as number, move: value.move }
        : null;
    case 'again':
    case 'leave':
      return { t: value.t };
    default:
      return null;
  }
}

export function cleanName(name: string): string {
  return name.trim().slice(0, 14) || 'Guest';
}
