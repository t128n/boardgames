import { type ComponentType, Suspense, use } from 'react';
import { type GameId, type Open, openGame } from '../games.ts';

/**
 * Makes a part of the page that opens the game named in `game`. Astro can only hand plain values to a part,
 * so each one looks the game up itself.
 */
export function part(Part: ComponentType<Open>) {
  function Opened({ game }: { game: GameId }) {
    return <Part {...use(openGame(game))} />;
  }
  return function GamePart(props: { game: GameId }) {
    return (
      <Suspense>
        <Opened {...props} />
      </Suspense>
    );
  };
}
