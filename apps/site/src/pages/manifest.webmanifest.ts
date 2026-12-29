import { link, pages } from '../about.ts';

/** What a phone needs to install the site as an app. */
export const GET = () =>
  Response.json({
    id: link(),
    name: 'Board games',
    description: 'Four games to play against the computer, on one phone or across phones.',
    start_url: link(),
    scope: link(),
    display: 'standalone',
    background_color: '#1b1a24',
    theme_color: '#1b1a24',
    icons: [
      { src: link('icon-192.png'), sizes: '192x192', type: 'image/png' },
      { src: link('icon-512.png'), sizes: '512x512', type: 'image/png' },
      { src: link('icon-full.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: pages.map(({ id, title }) => ({ name: title, url: link(`${id}/`) })),
  });
