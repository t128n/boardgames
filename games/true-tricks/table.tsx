import type { GameView } from '@boardgames/ui';
import type { Move, State } from './rules.ts';

export const view: GameView<State, Move> = {
  Table: ({ moves, act }) =>
    moves.map((move, i) => (
      <button type="button" key={i} onClick={() => act(move)}>
        {JSON.stringify(move)}
      </button>
    )),
  motion: () => ({}),
  prompt: () => 'Your turn',
  log: () => '',
};
