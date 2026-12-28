import { expect, test } from 'bun:test';
import { checkRules } from '@boardgames/engine/testing';
import { rules } from './rules.ts';

const GAMES = Number(process.env.GAMES ?? 200);

test('computer players finish every game', () => {
  expect(checkRules(rules, GAMES, 'bots').finished).toBe(GAMES);
}, 300_000);

test('random moves keep every promise the engine relies on', () => {
  expect(checkRules(rules, Math.ceil(GAMES / 5), 'random').finished).toBe(Math.ceil(GAMES / 5));
}, 300_000);
