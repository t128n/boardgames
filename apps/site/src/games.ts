import type { Rules } from '@boardgames/engine';
import { Session } from '@boardgames/engine/session';
import type { AnySession, GameView } from '@boardgames/ui';
import { deviceFor } from './device.ts';

interface Entry {
  rules(): Promise<Rules<unknown, unknown>>;
  view(): Promise<GameView<unknown, unknown>>;
}

/** Pairs a game's rules with its own table, then hides the types from the shared screens. */
function game<State, Move>(entry: {
  rules(): Promise<{ rules: Rules<State, Move> }>;
  view(): Promise<{ view: GameView<State, Move> }>;
}): Entry {
  return {
    rules: async () => (await entry.rules()).rules as unknown as Rules<unknown, unknown>,
    view: async () => (await entry.view()).view as unknown as GameView<unknown, unknown>,
  };
}

/** Every game on the site. Adding one takes a line here and a line in about.ts. */
export const games = {
  'low-dozen': game({
    rules: () => import('@boardgames/low-dozen/rules'),
    view: () => import('@boardgames/low-dozen/table'),
  }),
  'long-rows': game({
    rules: () => import('@boardgames/long-rows/rules'),
    view: () => import('@boardgames/long-rows/table'),
  }),
  'true-tricks': game({
    rules: () => import('@boardgames/true-tricks/rules'),
    view: () => import('@boardgames/true-tricks/table'),
  }),
  'clear-stack': game({
    rules: () => import('@boardgames/clear-stack/rules'),
    view: () => import('@boardgames/clear-stack/table'),
  }),
};

export type GameId = keyof typeof games;

export interface Open {
  session: AnySession;
  view: GameView<unknown, unknown>;
}

const open = new Map<GameId, Promise<Open>>();

/** The one session of a game on this page. Every part of the page shares it. */
export function openGame(id: GameId): Promise<Open> {
  let opening = open.get(id);
  if (!opening) {
    opening = Promise.all([games[id].rules(), games[id].view()]).then(([rules, view]) => ({
      session: new Session(rules, deviceFor(id)),
      view,
    }));
    open.set(id, opening);
  }
  return opening;
}
