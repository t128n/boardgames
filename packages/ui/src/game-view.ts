import type { Seat } from '@tabletop/engine';
import type { Person } from '@tabletop/engine/session';
import type { ComponentType, ReactNode } from 'react';
import type { Motion } from './stage.tsx';

/** What to do, and more about how to do it. */
export interface Instruction {
  do: string;
  hint: string;
}

interface PromptProps<State, Move> {
  state: State;
  me: Seat;
  people: Person[];
  moves: Move[];
}

export interface TableProps<State, Move> {
  state: State;
  /** The seat this screen belongs to. */
  me: Seat;
  people: Person[];
  /** What `me` may do now. Empty while waiting, so controls switch themselves off. */
  moves: Move[];
  act(move: Move): void;
  /**
   * The message, for a game with `promptInTable`. A table that waits for a second tap can say what that is with
   * its own instruction.
   */
  prompt(own?: Instruction): ReactNode;
}

/** What a game adds to the shared screens. */
export interface GameView<State, Move> {
  Table: ComponentType<TableProps<State, Move>>;
  motion(from: State, to: State): Motion;
  /** What the player should do. Only asked when `moves` is not empty. */
  prompt(props: PromptProps<State, Move>): string | Instruction;
  /** The table shows the message itself, except next to the scores. */
  promptInTable?: boolean;
  /** Replaces the shared text while others play and between rounds. */
  headline?(state: State, people: Person[]): string;
  /** What just happened. */
  log(state: State, people: Person[]): string;
  /** Makes the message stand out, such as during the last turns, and says so while others play. */
  alert?(state: State, people: Person[], me: Seat): string | null;
  /** The move that starts the next round, while the game waits between rounds. */
  nextRound?(state: State): Move | null;
  /** The scores after a round, instead of the table with every round. */
  Standings?: ComponentType<{ state: State; people: Person[] }>;
}

/**
 * The setup screen's picture and the rules. Rendered when the site is built, so none of it reaches the browser
 * as JavaScript. Astro renders components, not elements, which is why the pictures are components.
 */
export interface About {
  Hero: ComponentType;
  summary: string;
  rules: { Picture: ComponentType; text: string }[];
}
