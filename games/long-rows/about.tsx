import type { About } from '@boardgames/ui';
import { Die } from './dice.tsx';

type Shown = [value: number, row: number | null];

const dice =
  (...shown: Shown[]) =>
  () =>
    shown.map(([value, row], i) => <Die key={i} value={value} row={row} />);

export const about: About = {
  summary: 'Roll six dice and mark four rows without going back. For 2 to 6 players.',
  Hero: () => <div className="dice">{dice([5, null], [2, null], [6, 0], [3, 1], [4, 2], [1, 3])()}</div>,
  rules: [
    {
      Picture: dice([3, null], [4, null]),
      text: 'Someone rolls all six dice. Everyone may then mark the total of the two white dice on one line of their choice.',
    },
    {
      Picture: dice([3, null], [5, 1]),
      text: 'Next, only the roller may add one white die to one coloured die and mark that total on the matching line.',
    },
    {
      Picture: dice([2, 0], [6, 2]),
      text: "You travel each line from left to right. You may pass stops by, but you can't go back for them. Two lines count up and two count down.",
    },
    {
      Picture: dice([6, null]),
      text: 'If the roller marks nothing, they take a miss, worth −5 points.',
    },
    {
      Picture: dice([6, 0]),
      text: 'You need five marks on a line before you can take its last stop. That closes the line for everyone, removes its die and gives you one bonus mark.',
    },
    {
      Picture: dice([1, 3]),
      text: "The game ends at two closed lines or anyone's fourth miss. More marks on one line are worth much more: 1, 3, 6, 10, 15, 21 and so on. The most points win.",
    },
  ],
};
