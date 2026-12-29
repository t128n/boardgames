import type { About } from '@tabletop/ui';
import type { GameId } from './games.ts';

/* Only used while the site is built. Importing this from a browser script would ship every game's pictures. */

import { about as clearStack } from '@tabletop/clear-stack/about';
import clearStackTheme from '@tabletop/clear-stack/theme.css?raw';
import { about as longRows } from '@tabletop/long-rows/about';
import longRowsTheme from '@tabletop/long-rows/theme.css?raw';
import { about as lowDozen } from '@tabletop/low-dozen/about';
import lowDozenTheme from '@tabletop/low-dozen/theme.css?raw';
import { about as trueTricks } from '@tabletop/true-tricks/about';
import trueTricksTheme from '@tabletop/true-tricks/theme.css?raw';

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
