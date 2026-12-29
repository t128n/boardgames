# Tabletop

Four games for the browser: Low Dozen, Long Rows, True Tricks and Clear Stack. Play against the computer, pass one phone around, or play across phones without an account.

All names, artwork and rules texts are original. The sounds are recordings by [Kenney](https://kenney.nl) (CC0), cut by `packages/ui/sounds/make.py`.

## Run it

You need [Bun](https://bun.sh) and Node 22.23 or later.

```sh
bun install
bun run dev      # the site, at http://localhost:4321/tabletop/
bun run check    # lint, types and unit tests
bun run e2e      # builds the site and plays whole games in a browser
```

The first `bun run e2e` needs a browser. Run `bunx playwright install chromium` in `apps/site` once.

Every push to `main` runs all of this and then publishes the site to GitHub Pages. In the repository settings, set **Pages > Source** to **GitHub Actions**.

## How it fits together

```
apps/site         Astro pages, and the only place that knows every part
games/<name>      rules.ts, bot.ts, table.tsx, cards or dice, about.tsx, theme.css
packages/ui       shared screens, card movement, sound
packages/engine   runs the rules, for the host and the guests
packages/net      connects phones
```

- `packages/engine` and `packages/net` know nothing about each other. `apps/site/src/device.ts` joins them.
- Packages are not published or built. The site compiles their TypeScript.
- Imports only work for packages listed in `package.json`, and the engine is checked without browser types.

### One set of rules on every phone

Every phone runs the same rules. A card that a player may not see has the value `null`. When a guest makes a move, their phone plays it at once. If the rules need a hidden card or a random number, the phone stops there, keeps what it has shown and waits for the host.

The host sends each guest their own view after every move, as a list of visible steps. One message is enough to be up to date, so a phone that lost the connection only needs the latest one.

### What uses React

Astro renders the pages. React runs the parts that follow the game: setup and lobby, prompt, scores and the table. They share one session, which `apps/site/src/games.ts` opens. The hub and rules pages load no script files.

### Installing and playing offline

The build ends by writing `sw.js`, a service worker that keeps a copy of every file (`apps/site/offline`). Pages still come from the network first, so phones in one game run the same version. The copy is used when there is no connection, or when it takes longer than three seconds.

### Fitting the screen

A game page is exactly as tall as the screen and never scrolls. `Stage` gives the table the space that is left and scales it down when it is too tall, so give cards sizes in pixels, not in percent of the page. The browser tests play with a full table at several screen sizes and fail when anything leaves the screen.

## Add a game

1. Copy a folder in `games/` and give the package its own name.
2. Write `rules.ts` against `Rules` in `packages/engine/src/rules.ts`. Start with `rules.test.ts`: `checkRules` plays whole games and tells you when a hidden card leaks or a guest would see a step that the host does not send.
3. Write `table.tsx`. Mark every place a card can be with `data-k`, and let `motion` say which cards fly where.
4. Add a line to `apps/site/src/games.ts` and to `apps/site/src/about.ts`, and list the package in `apps/site/package.json`.

Raise `version` in a game's rules when saved games or guests on the previous version would no longer understand it.

## Connections

Phones connect directly over WebRTC. [PeerJS](https://peerjs.com) introduces them to each other. If that takes longer than three seconds, as it often does on mobile data, the game switches to a free public relay: [itty.ws](https://ittysockets.com), or the EMQX or HiveMQ test brokers. Messages through a relay are encrypted with a key made from the game code.

To use your own servers, open the page with `?server=https://your-host:9000/` for a PeerJS server or `?relay=wss://your-broker/mqtt` for an MQTT broker. The invite link has to carry the same address.

## Licences

The libraries in the published site are listed in `apps/site/public/licenses.txt`.
