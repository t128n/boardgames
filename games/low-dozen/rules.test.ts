import { expect, test } from 'bun:test';
import { last, run, seeded } from '@tabletop/engine';
import { checkRules } from '@tabletop/engine/testing';
import { type Face, fullDeck, type Move, rules, type State } from './rules.ts';

const GAMES = Number(process.env.GAMES ?? 200);

test('computer players finish every game', () => {
  expect(checkRules(rules, GAMES, 'bots').finished).toBe(GAMES);
}, 300_000);

test('random moves keep every promise the engine relies on', () => {
  expect(checkRules(rules, Math.ceil(GAMES / 5), 'random').finished).toBe(Math.ceil(GAMES / 5));
}, 300_000);

// The rules of the printed booklet, one by one. Cards in brackets are face down.
type Shown = number | [number] | null;
const FILLER: Shown[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const card = (c: Shown): Face | null =>
  c === null ? null : Array.isArray(c) ? { v: c[0], up: false } : { v: c, up: true };

function table(grids: Shown[][], change: Partial<State> = {}): State {
  return {
    phase: 'turn',
    round: 1,
    current: 0,
    starter: 0,
    ender: null,
    held: null,
    deck: [5, 5, 5, 5].map((v) => ({ v, up: false })),
    discard: [{ v: 6, up: true }],
    players: grids.map((grid) => ({ grid: grid.map(card), scores: [] })),
    note: null,
    ...change,
  };
}

function play(state: State, ...moves: Move[]): State {
  return moves.reduce((now, move) => {
    const [seat] = rules.turn(now);
    expect(rules.moves(now, seat!)).toContainEqual(move);
    return last(run(rules, now, seat!, move, { all: seeded(1) }).steps);
  }, state);
}

const points = (state: State) => state.players.map((p) => last(p.scores).points);
const top = (state: State, n: number) => state.discard.slice(-n).map((c) => c.v);

test('the deck has 150 cards', () => {
  const count = (v: number) => fullDeck().filter((c) => c === v).length;
  expect(fullDeck()).toHaveLength(150);
  expect([-2, -1, 0, 1, 12].map(count)).toEqual([5, 10, 15, 10, 10]);
});

test('a discard has to be swapped in, for a face-up or a face-down card', () => {
  const start = table([[[9], ...FILLER.slice(1)], FILLER.map((v) => [v as number] as [number])]);
  expect(rules.moves(start, 0).filter((m) => m.t === 'take')).toHaveLength(12);
  const end = play(start, { t: 'take', i: 0 });
  expect(end.players[0]!.grid[0]).toEqual({ v: 6, up: true });
  expect(last(end.discard)).toEqual({ v: 9, up: true });
});

test('discarding the drawn card means turning over one of your own', () => {
  const start = table([[[9], [8], ...FILLER.slice(2)], FILLER.map((v) => [v as number] as [number])]);
  const thrown = play(start, { t: 'draw' }, { t: 'discard' });
  expect(rules.moves(thrown, 0)).toEqual([
    { t: 'flip', i: 0 },
    { t: 'flip', i: 1 },
  ]);
});

test('a column completed by a swap goes on the discard pile after the swapped card', () => {
  const grid = [6, [2], [3], [4], 6, [6], [7], [8], 9, [10], [11], [12]] as Shown[];
  const end = play(table([grid, grid]), { t: 'take', i: 8 });
  expect(top(end, 4)).toEqual([9, 6, 6, 6]);
  expect([0, 4, 8].map((i) => end.players[0]!.grid[i])).toEqual([null, null, null]);
});

test('everyone else gets exactly one more turn after the last card is turned over', () => {
  const open = [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3] as Shown[];
  const closed = FILLER.map((v) => [v as number] as [number]);
  const flip = (i: number): Move[] => [{ t: 'draw' }, { t: 'discard' }, { t: 'flip', i }];
  const one = play(table([[...open, [3]], closed, closed]), ...flip(11));
  expect([one.ender, one.current, one.phase]).toEqual([0, 1, 'turn']);
  const two = play(one, ...flip(0));
  expect([two.current, two.phase]).toEqual([2, 'turn']);
  const over = play(two, ...flip(0));
  expect(over.phase).toBe('paused');
  expect(points(over)).toEqual([24, 78, 78]);
  expect(over.starter).toBe(0);
});

test('a column that turns out equal at the end is cleared too', () => {
  const equal = [[12], 1, 2, 3, [12], 4, 5, 6, 12, 7, 8, [0]] as Shown[];
  const start = table([equal, FILLER], { ender: 1 });
  const end = play(start, { t: 'draw' }, { t: 'discard' }, { t: 'flip', i: 11 });
  expect([0, 4, 8].map((i) => end.players[0]!.grid[i])).toEqual([null, null, null]);
  expect(points(end)).toEqual([36, 156]);
  expect(top(end, 3)).toEqual([12, 12, 12]);
});

test('the player who ended the round needs the lowest score alone, or their points double', () => {
  const low = (v: number) => [v, 1, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0] as Shown[];
  const score = (ender: number, other: number) => {
    const grid = low(other);
    grid[11] = [0];
    const start = table([grid, low(ender)], { ender: 1, deck: [{ v: 5, up: false }] });
    return points(play(start, { t: 'draw' }, { t: 'discard' }, { t: 'flip', i: 11 }))[1];
  };
  expect(score(4, 5)).toBe(4);
  expect(score(5, 5)).toBe(10);
  expect(score(5, 4)).toBe(10);
  expect(score(0, -2)).toBe(0);
  expect(score(-1, -2)).toBe(-1);
});

test('the game ends when someone reaches 100, and the lowest total wins', () => {
  const start = table([[...FILLER.slice(1), [1]], FILLER], { ender: 1 });
  start.players[1]!.scores.push({ points: 10, doubled: false });
  start.players[0]!.scores.push({ points: 21, doubled: false });
  const flip: Move[] = [{ t: 'draw' }, { t: 'discard' }, { t: 'flip', i: 11 }];
  const end = play(start, ...flip);
  expect(end.phase).toBe('over');
  expect(rules.winners(end)).toEqual([0]);
});
