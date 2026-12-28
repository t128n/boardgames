import type { About } from '@boardgames/ui';
import type { GameId } from './games.ts';

/* Only used while the site is built. Importing this from a browser script would ship every game's pictures. */

import { about as clearStack } from '@boardgames/clear-stack/about';
import clearStackTheme from '@boardgames/clear-stack/theme.css?raw';
import { about as longRows } from '@boardgames/long-rows/about';
import longRowsTheme from '@boardgames/long-rows/theme.css?raw';
import { about as lowDozen } from '@boardgames/low-dozen/about';
import lowDozenTheme from '@boardgames/low-dozen/theme.css?raw';
import { about as trueTricks } from '@boardgames/true-tricks/about';
import trueTricksTheme from '@boardgames/true-tricks/theme.css?raw';

export interface Page extends About {
  id: GameId;
  title: string;
  theme: string;
}

export const pages: Page[] = [
  { id: 'low-dozen', title: 'Low Dozen', theme: lowDozenTheme, ...lowDozen },
  { id: 'long-rows', title: 'Long Rows', theme: longRowsTheme, ...longRows },
  { id: 'true-tricks', title: 'True Tricks', theme: trueTricksTheme, ...trueTricks },
  { id: 'clear-stack', title: 'Clear Stack', theme: clearStackTheme, ...clearStack },
];

export const link = (path = '') => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;
