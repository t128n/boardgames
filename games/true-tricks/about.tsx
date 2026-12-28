import type { About } from '@boardgames/ui';
import { Face } from './cards.tsx';
import { BLANK, CROWN, type TrickCard } from './rules.ts';

const c = (s: number, v: number): TrickCard => ({ s, v });

const cards =
  (...shown: TrickCard[]) =>
  () =>
    shown.map((card) => (
      <span key={`${card.s} ${card.v}`} className="card">
        <Face card={card} />
      </span>
    ));

export const about: About = {
  summary: "Say exactly how many tricks you'll take. For 3 to 6 players.",
  Hero: () => (
    <div className="spread">
      {[c(0, 7), c(1, 13), c(-1, CROWN), c(2, 4), c(3, 11)].map((card) => (
        <span key={card.s} className="card">
          <Face card={card} />
        </span>
      ))}
    </div>
  ),
  rules: [
    {
      Picture: cards(c(1, 9), c(3, 2)),
      text: "Round 1 has one card each, round 2 has two, and so on. After looking at your cards, say exactly how many tricks you'll take.",
    },
    {
      Picture: cards(c(2, 12)),
      text: 'One card is turned over, and its suit is trump. A blank means no trump. For a crown, the dealer chooses. If every card is dealt, there is no trump.',
    },
    {
      Picture: cards(c(0, 3), c(0, 10)),
      text: 'Follow the first suit played if you can. The highest card of that suit takes the trick, unless someone plays a trump.',
    },
    {
      Picture: cards(c(-1, CROWN)),
      text: 'A crown can be played at any time and always wins. If there are several, the first one wins. After a crown leads, you may play anything.',
    },
    {
      Picture: cards(c(-1, BLANK)),
      text: 'A blank can be played at any time and loses. If everyone plays one, the first wins. When a blank leads, the next suit played counts.',
    },
    {
      Picture: cards(c(3, 1)),
      text: 'Hit your bid for 20 points plus 10 for each trick. Miss it and lose 10 for each trick too many or too few. The highest total wins.',
    },
  ],
};
