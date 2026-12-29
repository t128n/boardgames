import type { About } from '@tabletop/ui';
import { Face } from './cards.tsx';

const cards =
  (...values: (number | null)[]) =>
  () =>
    values.map((v, i) => (
      <span key={i} className="card small">
        <Face v={v} />
      </span>
    ));

export const about: About = {
  summary: 'Swap and clear cards to end up with the lowest score. For 2 to 8 players.',
  Hero: () => (
    <div className="spread">
      {[null, 12, 7, 4, 0, -2].map((v, i) => (
        <span key={i} className="card" style={{ transform: `rotate(${(i - 2.5) * 12}deg)` }}>
          <Face v={v} />
        </span>
      ))}
    </div>
  ),
  rules: [
    {
      Picture: cards(null, 4),
      text: 'Everyone gets 12 face-down cards and turns over two. The highest pair starts.',
    },
    { Picture: cards(3), text: 'On your turn, take the top discard and swap it for any of your cards.' },
    {
      Picture: cards(null),
      text: 'Or draw a card. Swap it in, or discard it and turn over one of yours.',
    },
    { Picture: cards(7, 7, 7), text: 'Three equal cards in a column are cleared away.' },
    {
      Picture: cards(1, 0),
      text: 'Once a player has no face-down cards, everyone else gets one more turn. Then all cards are turned over and added up. Columns that turn out equal are still cleared.',
    },
    {
      Picture: cards(9, 9),
      text: "If the player who ended the round doesn't have the lowest score alone, their points double, unless they are zero or less. They start the next round either way. The game ends when someone reaches 100, and the lowest total wins.",
    },
  ],
};
