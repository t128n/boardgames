import { last, type Seat } from '@tabletop/engine';
import { Chip, type Flight, type GameView, type Motion, type TableProps, useDrag } from '@tabletop/ui';
import { useState } from 'react';
import { Face, signed } from './cards.tsx';
import { type Face as Card, column, faceDown, type Move, type State, showing, total } from './rules.ts';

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
    'aria-label': describe(card, i),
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
              <span>{signed(showing(p))}</span>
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

/** Everyone's total on the way to 100, which ends the game. */
function Track({ state, people }: Props) {
  const taken = new Map<number, number>();
  return (
    <div className="track" aria-hidden="true">
      {Array.from({ length: 11 }, (_, i) => (
        <span key={i} className="tick" style={{ left: `${i * 10}%` }}>
          {i * 10}
        </span>
      ))}
      {state.players.map((p, seat) => {
        const at = Math.max(0, Math.min(100, total(p)));
        const near = Math.round(at / 4);
        const behind = taken.get(near) ?? 0;
        taken.set(near, behind + 1);
        const left = `calc(${at}% + ${behind * 9}px)`;
        return (
          <span key={seat} className="pawn" style={{ left, zIndex: behind + 1 }}>
            <Chip seat={seat} name={people[seat]!.name} />
          </span>
        );
      })}
    </div>
  );
}

function Table(props: Props) {
  const { state, me, moves, people, act } = props;
  const [picked, setPicked] = useState(false);
  const mine = state.players[me]!;
  const top = last(state.discard);

  const find = (t: Move['t'], i?: number) =>
    moves.find((m) => m.t === t && (i === undefined || ('i' in m && m.i === i)));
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
      <Track {...props} />
      <div className="play">
        <div className="piles">
          <div className="pile">
            <button
              type="button"
              className={`slot deck${find('draw') ? ' can' : ''}`}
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
          <div className="pile">
            <div className="slot">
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
            Drawn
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
        <section className="mine" aria-label="Your cards">
          <div className="who">
            <Chip seat={me} name={people[me]!.name} />
            <b>{people[me]!.name}</b>
            <span>On show {signed(showing(mine))}</span>
          </div>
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
  prompt({ state, me }) {
    const lastTurn = state.ender === null ? '' : 'Your last turn. ';
    switch (state.phase) {
      case 'reveal':
        return faceDown(state.players[me]!) === 12 ? 'Turn over two cards' : 'Turn over one more card';
      case 'turn':
        return `${lastTurn}Draw a card or take the ${signed(last(state.discard).v!)}`;
      case 'drawn':
        return `Swap the ${signed(state.held!.v!)} for one of your cards, or discard it`;
      default:
        return 'Turn over one card';
    }
  },
  alert: ({ ender, ...state }, people, me) => {
    if (ender === null || roundOver({ ender, ...state })) return null;
    if (state.current === ender) return 'Everyone had their last turn';
    return state.current === me ? 'Your last turn' : `Last turn for ${people[state.current]?.name}`;
  },
  nextRound: (state) => (state.phase === 'paused' ? { t: 'next' } : null),
};
