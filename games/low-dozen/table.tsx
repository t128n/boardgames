import { last, type Seat } from '@tabletop/engine';
import {
  Chip,
  type Flight,
  type GameView,
  type Instruction,
  type Motion,
  type TableProps,
  useDrag,
} from '@tabletop/ui';
import { useState } from 'react';
import { Face, signed } from './cards.tsx';
import {
  type Face as Card,
  column,
  faceDown,
  type Move,
  type Player,
  type State,
  showing,
  total,
} from './rules.ts';

type Props = TableProps<State, Move>;

const faceOf = (c: Card) => (c.up ? String(c.v) : 'down');
const place = (seat: Seat, i: number) => `cell-${seat}-${i}`;
const roundOver = (state: State) => state.phase === 'paused' || state.phase === 'over';

function describe(c: Card | null, i: number) {
  const where = `Row ${Math.floor(i / 4) + 1}, column ${(i % 4) + 1}`;
  return `${where}: ${c ? (c.up ? signed(c.v!) : 'face down') : 'empty'}`;
}

interface CellProps {
  seat: Seat;
  i: number;
  card: Card | null;
  fresh: boolean;
  /** Set when a tap does something. */
  onPick?: () => void;
  /** The card in hand would clear this column. */
  clears?: boolean;
  own: boolean;
}

function Cell({ seat, i, card, fresh, onPick, clears, own }: CellProps) {
  const marks = ['cell', !card && 'gone', fresh && 'fresh', onPick && 'can', clears && 'clears'].filter(
    Boolean,
  );
  const common = {
    className: marks.join(' '),
    'aria-label': `${describe(card, i)}${clears ? ', clears the column' : ''}`,
    'data-k': place(seat, i),
    'data-face': card ? faceOf(card) : undefined,
  };
  const face = card && (
    <span className="card">
      <Face v={card.up ? card.v : null} />
    </span>
  );
  if (!own) {
    return (
      <div role="img" {...common}>
        {face}
      </div>
    );
  }
  return (
    <button type="button" disabled={!onPick} onClick={onPick} data-drop={onPick && `cell ${i}`} {...common}>
      {face}
    </button>
  );
}

function OtherPlayers({ state, me, people }: Props) {
  return (
    <section className="others" aria-label="Other players">
      {state.players.map((p, seat) => {
        if (seat === me) return null;
        const now = seat === state.current && !roundOver(state);
        return (
          <div key={seat} className={`player small${now ? ' now' : ''}`}>
            <div className="who">
              <Chip seat={seat} name={people[seat]!.name} />
              <b>{people[seat]!.name}</b>
              <Points player={p} />
            </div>
            <div className="cells">
              {p.grid.map((card, i) => (
                <Cell key={i} seat={seat} i={i} card={card} fresh={isFresh(state, seat, i)} own={false} />
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function isFresh({ note, ...state }: State, seat: Seat, i: number) {
  return note?.seat === seat && note.cells.includes(i) && state.phase !== 'paused' && state.phase !== 'over';
}

/** Where everyone stands after a round, on the way to 100. */
function Standings({ state, people }: Pick<Props, 'state' | 'people'>) {
  const part = (points: number) => Math.max(0, Math.min(100, points));
  const rows = state.players
    .map((p, seat) => ({ seat, now: total(p), round: last(p.scores) }))
    .sort((a, b) => a.now - b.now);
  return (
    <div className="standings">
      {state.phase === 'paused' && <p>The lowest total wins. The game ends when someone reaches 100.</p>}
      <ol>
        {rows.map(({ seat, now, round }) => {
          const before = part(Math.min(now, now - round.points));
          return (
            <li key={seat}>
              <Chip seat={seat} name={people[seat]!.name} />
              <b>{people[seat]!.name}</b>
              <span>
                {round.points < 0 ? signed(round.points) : `+${round.points}`}
                {round.doubled ? ', doubled' : ''}
              </span>
              <strong>{signed(now)}</strong>
              <div className="bar" aria-hidden="true">
                <i style={{ width: `${before}%` }} />
                <i style={{ width: `${part(now) - before}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
      <div className="scale" aria-hidden="true">
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </div>
    </div>
  );
}

function Points({ player }: { player: Player }) {
  return (
    <span className="score">
      <strong>{signed(showing(player))} pts</strong>
      <span>{signed(total(player))} total</span>
    </span>
  );
}

const SWAP = 'Swap it with a card below';

function Table(props: Props) {
  const { state, me, moves, people, act, prompt } = props;
  const [picked, setPicked] = useState(false);
  const mine = state.players[me]!;
  const top = last(state.discard);

  const find = (t: Move['t'], i?: number) =>
    moves.find((m) => m.t === t && (i === undefined || ('i' in m && m.i === i)));
  const waiting = state.current !== me && !roundOver(state);
  const canTake = find('take') !== undefined;
  const taking = picked && canTake;
  const play = (move: Move | undefined) => {
    if (!move) return false;
    setPicked(false);
    act(move);
    return true;
  };

  const moveFor = (i: number) =>
    find('reveal', i) ?? find('flip', i) ?? find('swap', i) ?? (taking ? find('take', i) : undefined);
  const inHand = taking ? top.v : find('swap') ? (state.held?.v ?? null) : null;
  const clears = (i: number) =>
    inHand !== null &&
    column(i).every((k) => k === i || (mine.grid[k]?.up && mine.grid[k].v === inHand)) &&
    !(mine.grid[i]?.up && mine.grid[i].v === inHand);

  const tapPile = () => {
    if (!play(find('discard'))) setPicked(!taking);
  };
  useDrag({
    start: (name) => setPicked(name === 'pile'),
    drop(name, target) {
      if (target === 'pile') return name === 'hand' && play(find('discard'));
      const i = Number(target.split(' ')[1]);
      return play(name === 'pile' ? find('take', i) : find('swap', i));
    },
  });

  const pileLabel = find('discard') ? 'Discard the drawn card' : taking ? 'Put it back' : 'Take the discard';
  return (
    <>
      <OtherPlayers {...props} />
      <div className="play">
        <div className="piles">
          <div className="pile">
            <button
              type="button"
              className={`slot deck${find('draw') && !taking ? ' can' : ''}`}
              disabled={!find('draw')}
              aria-label="Draw a card"
              onClick={() => play(find('draw'))}
            >
              <span className="card" data-k="deck">
                <Face v={null} />
              </span>
            </button>
            Deck
          </div>
          <div className="hand">
            {state.held && (
              <span
                className="card"
                role="img"
                aria-label={state.held.up ? `Drawn card: ${signed(state.held.v!)}` : 'Drawn card'}
                data-k="hand"
                data-face={faceOf(state.held)}
                data-drag={find('swap') && 'hand'}
              >
                <Face v={state.held.up ? state.held.v : null} />
              </span>
            )}
          </div>
          <div className="pile">
            <button
              type="button"
              className={`slot${canTake || find('discard') ? ' can' : ''}${taking ? ' picked' : ''}`}
              disabled={!canTake && !find('discard')}
              aria-label={`${pileLabel}. Top card: ${top.up ? signed(top.v!) : 'face down'}`}
              data-drop={find('discard') && 'pile'}
              onClick={tapPile}
            >
              {state.discard.slice(-3, -1).map((card, k) => (
                <span key={k} className="under">
                  <Face v={card.up ? card.v : null} />
                </span>
              ))}
              <span
                className="card"
                data-k="pile"
                data-face={faceOf(top)}
                data-drag={canTake ? 'pile' : undefined}
              >
                <Face v={top.up ? top.v : null} />
              </span>
            </button>
            Discard
          </div>
        </div>
        <section className={`mine${waiting ? ' waiting' : ''}`} aria-label={`Cards of ${people[me]!.name}`}>
          <header>
            {prompt(taking ? { do: `Place the ${signed(top.v!)}`, hint: SWAP } : undefined)}
            <Chip seat={me} name={people[me]!.name} />
            <Points player={mine} />
          </header>
          <div className="cells">
            {mine.grid.map((card, i) => {
              const move = moveFor(i);
              return (
                <Cell
                  key={i}
                  seat={me}
                  i={i}
                  card={card}
                  own
                  fresh={isFresh(state, me, i)}
                  clears={clears(i)}
                  {...(move && { onPick: () => play(move) })}
                />
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}

function motion(from: State, to: State): Motion {
  const shown = change(from, to);
  // Nobody should miss that the round is about to end, or that their own last turn is over.
  if (from.ender === null && to.ender !== null && !roundOver(to)) {
    return { ...shown, hold: 1500, sound: 'yourTurn' };
  }
  if (from.current !== to.ender && to.current === to.ender && !roundOver(to)) return { ...shown, hold: 900 };
  return shown;
}

function change(from: State, to: State): Motion {
  if (roundOver(from) && to.phase === 'reveal') {
    const flights = to.players.flatMap((p, seat) =>
      p.grid.map(
        (_, i): Flight => ({ from: 'deck', to: place(seat, i), show: 'in', delay: (i + seat) * 32 }),
      ),
    );
    return { flights, sound: 'shuffle' };
  }
  const cleared = to.players.flatMap((p, seat) =>
    [0, 1, 2, 3]
      .filter((i) => from.players[seat]!.grid[i] && !p.grid[i])
      .map((i) => ({ seat, cells: column(i), v: from.players[seat]!.grid[i]!.v! })),
  );
  const [first] = cleared;
  if (first) {
    const cards = cleared.flatMap(({ seat, cells }) => cells.map((i) => place(seat, i)));
    const flights = cards.map((from, k): Flight => {
      return { from, to: 'pile', show: k === cards.length - 1 ? 'in' : 'out', delay: 300 + k * 60 };
    });
    const label = {
      at: place(first.seat, first.cells[1]!),
      text: `${first.v > 0 ? '−' : '+'}${Math.abs(first.v * 3)}`,
    };
    return { flights, sound: 'good', ...(first.v !== 0 && { label }), ...(roundOver(to) && { hold: 700 }) };
  }
  if (roundOver(to)) return { hold: 300 };
  // Everyone turns over their last cards. Time to look at them.
  if (to.current === to.ender && to.players.every((p) => !faceDown(p))) return { hold: 900 };
  if (!from.held && to.held) return { flights: [{ from: 'deck', to: 'hand', show: 'in' }] };
  if (from.held && !to.held && to.phase === 'flip') {
    return { flights: [{ from: 'hand', to: 'pile', show: 'in' }] };
  }

  const seat = from.current;
  const before = from.players[seat]!.grid;
  const after = to.players[seat]!.grid;
  const changed = before.flatMap((c, i) => (c && (after[i]?.v !== c.v || after[i]?.up !== c.up) ? [i] : []));
  const placed = changed[0];
  if (placed !== undefined && (from.phase === 'turn' || from.phase === 'drawn')) {
    return {
      flights: [
        { from: from.phase === 'drawn' ? 'hand' : 'pile', to: place(seat, placed), show: 'in' },
        { from: place(seat, placed), to: 'pile', show: 'in', delay: 60 },
      ],
    };
  }
  return { hold: 150 };
}

function log({ note, ender, ...state }: State, people: Props['people']): string {
  const name = (seat: Seat) => people[seat]?.name ?? '';
  if (roundOver({ note, ender, ...state }) && ender !== null) {
    const { doubled } = last(state.players[ender]!.scores);
    const lost = doubled ? " but didn't have the lowest score alone, so their points doubled" : '';
    return `${name(ender)} ended the round${lost}.`;
  }
  if (!note) return '';
  if (note.seat === ender && state.current !== ender) {
    return `${name(ender)} turned over all cards. One last turn for everyone else.`;
  }
  const v = signed(note.v);
  const text = () => {
    switch (note.t) {
      case 'reveal':
        return `turned over ${v}.`;
      case 'draw':
        return `drew ${v}.`;
      case 'discard':
        return `discarded ${v}.`;
      case 'take':
        return `took ${v} and swapped out ${signed(note.out)}.`;
      case 'swap':
        return `drew ${v} and swapped out ${signed(note.out)}.`;
      case 'flip':
        return `discarded ${signed(note.out)} and turned over ${v}.`;
    }
  };
  const cleared = 'cleared' in note && note.cleared ? ' That cleared a column.' : '';
  return `${name(note.seat)} ${text()}${cleared}`;
}

export const view: GameView<State, Move> = {
  Table,
  motion,
  log,
  promptInTable: true,
  Standings,
  prompt({ state, me, moves }): Instruction {
    switch (state.phase) {
      case 'reveal':
        return faceDown(state.players[me]!) === 12
          ? { do: 'Flip two cards', hint: 'Tap any two of yours' }
          : { do: 'Flip one more card', hint: 'Tap one that is still face down' };
      case 'turn': {
        const lastTurn = state.ender === null ? '' : 'Your last turn. ';
        const top = signed(last(state.discard).v!);
        return { do: 'Take a card', hint: `${lastTurn}From the deck, or the ${top}` };
      }
      case 'drawn': {
        const canDiscard = moves.some((m) => m.t === 'discard');
        return {
          do: `Place your ${signed(state.held!.v!)}`,
          hint: canDiscard ? `${SWAP}, or discard it and flip one` : SWAP,
        };
      }
      default:
        return { do: 'Flip one card', hint: 'Tap one that is still face down' };
    }
  },
  headline(state, people) {
    if (!roundOver(state)) return `${people[state.current]?.name}'s turn`;
    const totals = state.players.map(total);
    const best = Math.min(...totals);
    const leaders = people.filter((_, seat) => totals[seat] === best).map((p) => p.name);
    return leaders.length > 1 ? `Tied for the lead: ${leaders.join(', ')}` : `${leaders[0]} is in the lead`;
  },
  alert: ({ ender, ...state }, people, me) => {
    if (ender === null || roundOver({ ender, ...state })) return null;
    if (state.current === ender) return 'Everyone had their last turn';
    return state.current === me ? 'Your last turn' : `Last turn for ${people[state.current]?.name}`;
  },
  nextRound: (state) => (state.phase === 'paused' ? { t: 'next' } : null),
};
