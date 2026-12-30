import { type Browser, expect, type Page, test } from '@playwright/test';

const PEER = 'http://127.0.0.1:9123/';
const RELAY = 'ws://127.0.0.1:9124/mqtt';
const ROUTES = {
  direct: `?server=${PEER}&relay=`,
  relay: `?relay-only&relay=${RELAY}`,
  // Nothing listens there, so the game has to switch to the relay by itself.
  'blocked direct': `?server=http://127.0.0.1:9199/&relay=${RELAY}`,
};
/** Longer than it takes to notice a lost connection and make a new one. */
const STALL = 30_000;
const GAMES = ['low-dozen', 'long-rows', 'true-tricks', 'clear-stack'];

/** A phone of its own: separate storage, quick cards, and any script error fails the test. */
async function phone(browser: Browser, errors: string[]): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('boardgames-settings', JSON.stringify({ sound: true, fast: true }));
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  return page;
}

/** Taps something that is allowed right now, the way an impatient player would. */
function tapSomething(page: Page): Promise<void> {
  return page.evaluate(() => {
    const usable = (selector: string) =>
      [...document.querySelectorAll<HTMLButtonElement>(selector)].filter(
        (b) => b.offsetParent && !b.disabled,
      );
    const next = usable('.result .btn.main, .cover .btn')[0];
    const all = usable('.stage button:not(.prompt button)');
    // Working on face-down cards is what ends a round of Low Dozen.
    const hidden = all.filter((b) => b.ariaLabel?.includes('face down'));
    // Clear Stack only ends when somebody clears their stack, which takes long by luck alone.
    const helpful = [...usable('.shared .goal'), ...usable('.own .hold:not(.on)')].slice(0, 1);
    const good = hidden.length ? hidden : helpful;
    const wanted = good.length && Math.random() < 0.7 ? good : all;
    const button = next ?? wanted[Math.floor(Math.random() * wanted.length)];
    button?.click();
  });
}

const isOver = (page: Page) => page.getByText(/^(Winner|Tied for the win): /).isVisible();

async function playUntilOver(pages: Page[], each: (seconds: number) => Promise<void> = async () => {}) {
  const start = Date.now();
  let table = '';
  let moved = start;
  while (!(await isOver(pages[0]!))) {
    for (const page of pages) await tapSomething(page);
    const now = await pages[0]!.locator('main').innerText();
    if (now !== table) [table, moved] = [now, Date.now()];
    if (Date.now() - moved > STALL) {
      const shown = await Promise.all(pages.map((page) => page.locator('main').innerText()));
      throw new Error(`The game stopped. The phones show: ${JSON.stringify(shown)}`);
    }
    await each((Date.now() - start) / 1000);
    await pages[0]!.waitForTimeout(25);
  }
}

async function choose(page: Page, game: string) {
  if (game === 'true-tricks') await page.getByLabel('Length').selectOption('5');
}

async function meet(browser: Browser, game: string, route: string, errors: string[]) {
  const host = await phone(browser, errors);
  const guest = await phone(browser, errors);
  await host.goto(`${game}/${route}`);
  await host.getByRole('button', { name: 'Invite other phones' }).click();
  const code = await host.locator('.code').innerText();
  if (game === 'true-tricks') await host.getByRole('button', { name: 'Add computer' }).click();
  await choose(host, game);
  await guest.goto(`${game}/${route}#join=${code}`);
  await guest.getByLabel('Your name').fill('Ada');
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(guest.getByText("You're in")).toBeVisible({ timeout: 30_000 });
  // Someone who plays to win, or two random players could go on for a long time.
  if (game === 'clear-stack') await host.getByRole('button', { name: 'Add computer' }).click();
  await host.getByRole('button', { name: 'Start game' }).click();
  await expect(guest.locator('.stage')).toBeVisible();
  return { host, guest };
}

for (const game of GAMES) {
  test(`${game}: one phone, passed between two people and the computer`, async ({ browser }) => {
    const errors: string[] = [];
    const page = await phone(browser, errors);
    await page.goto(`${game}/`);
    await page.getByLabel('Type of player 2').selectOption('person');
    await choose(page, game);
    await page.getByRole('button', { name: 'Start game' }).click();
    const secret = game === 'true-tricks' || game === 'clear-stack';
    if (secret) await expect(page.getByText('Pass the phone, then show the cards.')).toBeVisible();
    await playUntilOver([page]);
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 480 });
    expect(await outside(page)).toEqual([]);
    await page.setViewportSize(size);
    await page.getByRole('button', { name: 'Play again' }).click();
    await expect(page.locator('.result')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test(`${game}: two phones, with both pages reloaded on the way`, async ({ browser }) => {
    const errors: string[] = [];
    const { host, guest } = await meet(browser, game, ROUTES.direct, errors);
    const due = [
      { after: 4, reload: guest },
      { after: 10, reload: host },
    ];
    await playUntilOver([host, guest], async (seconds) => {
      if (!due[0] || seconds < due[0].after) return;
      await due.shift()!.reload.reload();
      await expect(guest.locator('.stage')).toBeVisible({ timeout: 30_000 });
      await expect(guest.getByText('Reconnecting')).toBeHidden({ timeout: 40_000 });
    });
    await expect(guest.locator('.result')).toBeVisible({ timeout: 20_000 });
    const scores = '.result :is(table, ol)';
    expect(await guest.locator(scores).innerText()).toBe(await host.locator(scores).innerText());
    expect(errors).toEqual([]);
  });
}

for (const route of ['relay', 'blocked direct'] as const) {
  test(`two phones meet over the relay (${route})`, async ({ browser }) => {
    const errors: string[] = [];
    const { host, guest } = await meet(browser, 'long-rows', ROUTES[route], errors);
    await playUntilOver([host, guest]);
    await expect(guest.locator('.result')).toBeVisible({ timeout: 20_000 });
    expect(errors).toEqual([]);
  });
}

/** What sticks out of the screen, or makes the page scroll. */
const outside = (page: Page) =>
  page.evaluate(async () => {
    // The table refits just before a frame is painted. An observer made now runs after the table's own,
    // so what follows is what a player sees.
    await new Promise<void>((done) => {
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        done();
      });
      observer.observe(document.documentElement);
    });
    const { scrollWidth, scrollHeight } = document.documentElement;
    const parts = document.querySelectorAll<HTMLElement>(
      '.top, .prompt, .stage button, .stage [role=img], .btn',
    );
    const out = [...parts].filter((part) => {
      const { left, right, top, bottom, width } = part.getBoundingClientRect();
      const seen = width > 0 && !part.closest('dialog, .seats');
      return seen && (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1);
    });
    const found = out.map((part) => part.ariaLabel ?? part.className);
    if (scrollWidth > innerWidth || scrollHeight > innerHeight)
      found.push(`page ${scrollWidth}x${scrollHeight}`);
    return found;
  });

const SCREENS = [
  { width: 320, height: 568 },
  { width: 390, height: 664 },
  { width: 667, height: 331 },
  { width: 1280, height: 720 },
];
for (const game of GAMES) {
  for (const viewport of SCREENS) {
    const size = `${viewport.width}x${viewport.height}`;
    test(`${game}: a full table fits a ${size} screen`, async ({ browser }) => {
      const page = await phone(browser, []);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`${game}/`);
      const add = page.getByRole('button', { name: 'Add player' });
      await add.waitFor();
      while (await add.isEnabled()) await add.click();
      expect(await outside(page)).toEqual([]);
      await page.getByRole('button', { name: 'Start game' }).click();
      const end = Date.now() + 20_000;
      const scores = page.locator('.result');
      while (Date.now() < end && !(await scores.isVisible())) {
        await tapSomething(page);
        expect(await outside(page)).toEqual([]);
        await page.waitForTimeout(40);
      }
      expect(await outside(page)).toEqual([]);
    });
  }
}

/** Watches every painted frame for moving cards that fall apart or land beside their place. */
function watchCards() {
  const found = new Set<string>();
  Object.assign(window, { found });
  const look = () => {
    const loose = [...document.querySelectorAll<HTMLElement>('.loose')];
    for (const card of loose) {
      const box = card.getBoundingClientRect();
      for (const part of card.querySelectorAll('.card, :not(svg) > svg')) {
        const { width, height } = part.getBoundingClientRect();
        if (width > box.width * 1.06 + 1 || height > box.height * 1.06 + 1)
          found.add(`too large: ${card.className}`);
      }
    }
    for (const place of document.querySelectorAll<HTMLElement>('.stage [data-k][style*="hidden"]')) {
      const { left, top, width } = place.getBoundingClientRect();
      const near = loose.some(
        ({ style }) => Math.hypot(parseFloat(style.left) - left, parseFloat(style.top) - top) < 2,
      );
      if (width && !near) found.add(`lands beside ${place.dataset.k}`);
    }
  };
  const frame = () => {
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      look();
    });
    observer.observe(document.documentElement);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

for (const game of GAMES) {
  test(`${game}: cards stay whole and land in their place`, async ({ browser }) => {
    const errors: string[] = [];
    const page = await phone(browser, errors);
    await page.goto(`${game}/`);
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('.prompt')).toBeVisible();
    await page.evaluate(watchCards);
    const end = Date.now() + 25_000;
    while (Date.now() < end) {
      await tapSomething(page);
      await page.waitForTimeout(60);
    }
    expect(await page.evaluate(() => [...(window as unknown as { found: Set<string> }).found])).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('low-dozen: when a computer turns over its last card, you still get your last turn', async ({
  browser,
}) => {
  const page = await phone(browser, []);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('low-dozen/');
  await page.getByLabel('Name of player 2').fill('Maximilia Mara');
  await page.getByLabel('Name of player 3').fill('Alexandra Otis');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('.stage')).toBeVisible();
  // Mara has one face-down card left and moves next. After her come Otis and you.
  await page.evaluate(() => {
    const key = 'boardgames-low-dozen-game';
    const saved = JSON.parse(localStorage.getItem(key)!);
    const { state } = saved.game;
    const cards = (v: number, hidden: number) =>
      Array.from({ length: 12 }, (_, i) => ({ v: v + (i % 5), up: i >= hidden }));
    [cards(4, 2), cards(-2, 1), cards(4, 4)].forEach((grid, seat) => {
      state.players[seat].grid = grid;
    });
    Object.assign(state, { phase: 'turn', current: 1, ender: null, starter: 0, held: null, note: null });
    state.discard = [{ v: 12, up: true }];
    state.deck.push({ v: 12, up: false });
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.goto('about:blank');
  await page.goto('low-dozen/');
  // The messages change, but the table never moves.
  const table = () => page.locator('.space').boundingBox();
  await expect(page.locator('.prompt')).toBeVisible();
  const before = await table();
  await expect(page.getByText(/Mara turned over all cards. One last turn for everyone else/)).toBeVisible();
  await expect(page.locator('.prompt.urgent')).toBeVisible();
  expect(await table()).toEqual(before);
  await expect(page.getByText(/^Your last turn\. /)).toBeVisible({ timeout: 15_000 });
  expect(await table()).toEqual(before);
  await expect(page.locator('.result')).toBeHidden();
  await page.getByRole('button', { name: 'Draw a card' }).click();
  await page.locator('.mine .cell:not(:disabled)').first().click();
  await expect(page.locator('.result')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Mara ended the round/)).toBeVisible();
});

test('cards, dice and chips are heard', async ({ browser }) => {
  const errors: string[] = [];
  const page = await phone(browser, errors);
  await page.addInitScript(() => {
    const heard: { at: number; loud: number; early: number }[] = [];
    Object.assign(window, { heard });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, length = 0) {
      const { sampleRate } = this.buffer!;
      const take = this.buffer!.getChannelData(0).slice(offset * sampleRate, (offset + length) * sampleRate);
      const loud = take.reduce((most, level) => Math.max(most, Math.abs(level)), 0);
      heard.push({ at: when, loud, early: take.findIndex((level) => Math.abs(level) > 0.03) / sampleRate });
      return start.call(this, when, offset, length);
    };
  });
  await page.goto('low-dozen/');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('.stage')).toBeVisible();
  await expect
    .poll(
      async () => {
        await tapSomething(page);
        return page.evaluate(() => (window as unknown as { heard: unknown[] }).heard.length);
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(12);
  const heard = await page.evaluate(
    () => (window as unknown as { heard: { loud: number; early: number }[] }).heard,
  );
  // Every take holds a whole recording that starts right away.
  for (const { loud, early } of heard) {
    expect(loud).toBeGreaterThan(0.4);
    expect(early).toBeLessThan(0.03);
  }
  expect(errors).toEqual([]);
});

test('dragging a card selects no text', async ({ browser }) => {
  const page = await phone(browser, []);
  await page.goto('low-dozen/');
  await page.getByRole('button', { name: 'Start game' }).click();
  const card = page.locator('.mine .cell').first();
  await card.waitFor();
  const from = (await page.locator('.others').boundingBox())!;
  const to = (await page.locator('.mine .cell').last().boundingBox())!;
  await page.mouse.move(from.x + 5, from.y + 5);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 8 });
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('');
  await page.mouse.up();
  await page.keyboard.press('ControlOrMeta+a');
  expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe('');
});

test('the site can be installed and played without a connection', async ({ page, context }) => {
  await page.goto('');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const devtools = await context.newCDPSession(page);
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
  // Test browsers are always private windows, which cannot install anything.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);

  await page.reload();
  await context.setOffline(true);
  await page.reload();
  for (const game of GAMES) {
    await page.goto(`${game}/rules/`);
    await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
    await page.goto(`${game}/`);
    await expect(page.getByText("Who's playing?")).toBeVisible();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('.stage button').first()).toBeVisible();
  }
});

test('the hub and the rules pages send no scripts', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  await page.goto('');
  await page.getByRole('link', { name: 'Low Dozen' }).click();
  await expect(page.getByText("Who's playing?")).toBeVisible();
  expect(scripts.length).toBeGreaterThan(0);
  scripts.length = 0;
  await page.goto('');
  for (const game of GAMES) await page.goto(`${game}/rules/`);
  expect(scripts).toEqual([]);
});
