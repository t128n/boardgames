import type { About } from '@boardgames/ui';
import { Face } from './cards.tsx';
import { ANY } from './rules.ts';

const cards =
  (...values: (number | null)[]) =>
  () =>
    values.map((v, i) => (
      <span key={i} className="card">
        <Face v={v} />
      </span>
    ));

export const about: About = {
  summary: 'Be first to empty your stack by building shared piles from 1 to 12. For 2 to 6 players.',
  Hero: () => (
    <div className="fanned">
      {[1, 4, ANY, 8, 12].map((v) => (
        <span key={v} className="card">
          <Face v={v} />
        </span>
      ))}
    </div>
  ),
  rules: [
    {
      Picture: cards(null, 7),
      text: 'Be the first to play every card in your own stack. Only its top card is face up.',
    },
    {
      Picture: cards(1, 2),
      text: 'Four shared piles in the middle count up from 1 to 12. Everyone plays on all of them. A finished pile is cleared away.',
    },
    {
      Picture: cards(4, 9),
      text: 'Your turn starts with five cards in hand. Play as many as you like from your stack, your hand or the front of your four side piles. Play all five from your hand and you draw five more.',
    },
    { Picture: cards(ANY), text: 'An any card stands for whatever number is needed.' },
    { Picture: cards(6), text: 'End your turn by setting one hand card aside on a side pile.' },
    {
      Picture: cards(null),
      text: 'If nobody can move any more, the shortest stack wins. Games with 5 or 6 players use at most 20 cards each. You can tap cards or drag them.',
    },
  ],
};
