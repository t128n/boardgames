import { deal, initialOptions, last, type Options, type Rules, run, same, seeded } from './rules.ts';

type Tree = { [key: string]: unknown };

/** The real cards behind every value that `seen` hides. */
function hiddenCards(real: unknown, seen: unknown, found: { v: unknown }[] = []): { v: unknown }[] {
  if (real === null || typeof real !== 'object') return found;
  const [r, s] = [real as Tree, seen as Tree];
  if ('v' in r && s.v === null && r.v !== null) found.push(r as { v: unknown });
  for (const key of Object.keys(r)) hiddenCards(r[key], s[key], found);
  return found;
}

/** Swaps the hidden cards around, keeping each card's own fields together. */
function reshuffleHidden(real: unknown, seen: unknown) {
  const cards = hiddenCards(real, seen) as Tree[];
  const faces = cards.map(({ up: _, ...face }) => face);
  faces.push(faces.shift() ?? {});
  cards.forEach((card, i) => {
    Object.assign(card, faces[i]);
  });
}

export interface Report {
  finished: number;
  moves: number;
  /** Shown in full on a guest's phone before the host answers. */
  instant: number;
  /** Started on a guest's phone, finished when the host answers. */
  started: number;
}

/**
 * Plays whole games and throws when a game breaks a promise the engine relies on:
 * a player can list their own moves, hidden cards never influence what a seat receives,
 * and every step a guest shows early is exactly the step the host sends.
 */
export function checkRules<State, Move>(
  rules: Rules<State, Move>,
  games: number,
  how: 'bots' | 'random',
): Report {
  const report: Report = { finished: 0, moves: 0, instant: 0, started: 0 };
  const fail = (what: string, detail?: unknown): never => {
    throw new Error(`${rules.id}: ${what}${detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`);
  };
  for (let game = 0; game < games; game++) {
    const random = seeded(game + 1);
    const seats = rules.min + (game % (rules.max - rules.min + 1));
    const options: Options = initialOptions(rules);
    for (const o of rules.options) options[o.id] = o.choices[game % o.choices.length]!.value;
    let state = deal(rules as Rules<State, never>, seats, options, random);
    let turns = 0;
    while (!rules.winners(state)) {
      if (++turns > 20000) fail('a game never ends', { game });
      const turn = rules.turn(state);
      if (!turn.length) fail('nobody can act');
      const seat = turn[Math.floor(random() * turn.length)]!;
      const moves = rules.moves(state, seat);
      const mine = rules.hide(state, seat);
      if (!moves.length) fail('no legal move for a player on turn');
      if (!same(rules.moves(mine, seat), moves)) fail('a player cannot list their own moves');
      let move = moves[Math.floor(random() * moves.length)]!;
      if (how === 'bots') {
        const choice = rules.bot(mine, seat, random);
        if (choice && !moves.some((m) => same(m, choice))) fail('computer player broke the rules', choice);
        move = choice ?? moves[0]!;
      }
      if (turns % 7 === 0) {
        for (let viewer = -1; viewer < seats; viewer++) {
          const seen = rules.hide(state, viewer);
          const twin = structuredClone(state);
          reshuffleHidden(twin, seen);
          if (!same(rules.hide(twin, viewer), seen)) fail('hidden cards leak to seat', viewer);
        }
      }
      const host = run(rules, state, seat, move, { all: random });
      const guest = run(rules, mine, seat, move, { only: seat });
      guest.steps.forEach((step, i) => {
        const truth = host.steps[i] && rules.hide(host.steps[i], seat);
        if (!same(step, truth)) fail(`a guest's early step ${i} differs from the host's for`, move);
      });
      if (guest.done && guest.steps.length !== host.steps.length) fail('step count differs for', move);
      report.moves++;
      if (guest.done) report.instant++;
      else if (guest.steps.length) report.started++;
      state = last(host.steps);
    }
    report.finished++;
  }
  return report;
}
