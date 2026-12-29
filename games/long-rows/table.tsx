import { last, type Seat } from '@boardgames/engine';
import { Chip, type GameView, type Motion, type TableProps } from '@boardgames/ui';
import { Die } from './dice.tsx';
import { type Move, marks, numberAt, type Player, points, ROWS, type State } from './rules.ts';

type Props = TableProps<State, Move>;

const POSITIONS = Array.from({ length: 11 }, (_, i) => i);
const signed = (n: number) => String(n).replace('-', '−');

function Flag() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 3v18" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d="M7 4h13l-4 4.5 4 4.5H7Z" fill="currentColor" />
    </svg>
  );
}

function OtherPlayers({ state, me, people }: Props) {
  return (
    <section className="others" aria-label="Other players">
      {state.players.map((p, seat) => {
        if (seat === me) return null;
        const now = seat === state.current && state.phase !== 'over';
        return (
          <div key={seat} className={`player${now ? ' now' : ''}`}>
            <div className="who">
              <Chip seat={seat} name={people[seat]!.name} />
              <b>{people[seat]!.name}</b>
              <span>{signed(points(p))}</span>
            </div>
            {ROWS.map((name, row) => (
              <div
                key={name}
                className={`bar${state.locked[row] ? ' shut' : ''}`}
                data-row={row}
                role="img"
                aria-label={`${name}: ${marks(p, row)} marked`}
              >
                {POSITIONS.map((i) => (
                  <i key={i} className={p.rows[row]!.includes(i) ? 'x' : undefined} />
                ))}
                <i className={p.lock[row] ? 'x' : undefined} />
              </div>
            ))}
            {p.misses > 0 && <div className="misses">{p.misses === 1 ? '1 miss' : `${p.misses} misses`}</div>}
          </div>
        );
      })}
    </section>
  );
}

function Dice({ state }: Props) {
  const { dice, rolls, phase, locked } = state;
  if (!dice) return <div className="dice table-dice" />;
  const used = phase === 'roll' || phase === 'over';
  return (
    <section className="dice table-dice" aria-label="Dice">
      {dice.white.map((value, i) => (
        <Die key={`w${i} ${rolls}`} value={value} row={null} rolled order={i} idle={used} label="White" />
      ))}
      {dice.color.map((value, row) =>
        locked[row] ? null : (
          <Die
            key={`${row} ${rolls}`}
            value={value}
            row={row}
            rolled
            order={row + 2}
            idle={used || phase === 'white'}
            label={ROWS[row]!}
          />
        ),
      )}
    </section>
  );
}

/** One traveller for each route. It stands on the last number you marked. */
const TRAVELLERS = [
  <path
    key="train"
    d="M3 7h9v-3h8v13H3ZM5 3h3v4H5ZM14.5 6.5v4h3v-4Z M7 17a2.3 2.3 0 1 0 .1 0ZM16 17a2.3 2.3 0 1 0 .1 0Z"
  />,
  <path
    key="balloon"
    d="M12 1.5a7.5 7.5 0 0 1 7.5 7.5c0 3.5-3 5.5-4.5 7.5H9c-1.5-2-4.5-4-4.5-7.5A7.5 7.5 0 0 1 12 1.5ZM9 18h6v4.5H9Z"
  />,
  <path key="ship" d="M11 2h2v3l6 7h-6v2h9l-3 7H5l-3-7h9V5Z" />,
  <path
    key="bus"
    d="M2 5h18a2 2 0 0 1 2 2v11H2ZM4.5 8v4h4V8ZM10 8v4h4V8ZM15.5 8v4h4V8ZM7 16a2.5 2.5 0 1 0 .1 0ZM17 16a2.5 2.5 0 1 0 .1 0Z"
  />,
];

function Traveller({ row }: { row: number }) {
  return (
    <svg className="traveller" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
      {TRAVELLERS[row]}
    </svg>
  );
}

function Lane({ state, me, moves, act, row }: Props & { row: number }) {
  const p = state.players[me]!;
  const marked = p.rows[row]!;
  const { note } = state;
  return (
    <div className={`lane${state.locked[row] ? ' shut' : ''}`} data-row={row}>
      {POSITIONS.map((i) => {
        const move = moves.find((m) => m.t === 'mark' && m.row === row && m.i === i);
        const x = marked.includes(i);
        const passed = !x && marked.length > 0 && i < last(marked);
        const fresh = x && note && 'row' in note && note.seat === me && note.row === row && note.i === i;
        const look = ['stop', x && 'x', fresh && 'fresh', move && 'can', passed && 'passed'];
        return (
          <button
            type="button"
            key={i}
            className={look.filter(Boolean).join(' ')}
            disabled={!move}
            aria-label={`${ROWS[row]} ${numberAt(row, i)}${x ? ', marked' : ''}`}
            onClick={() => move && act(move)}
          >
            {x && i === last(marked) ? <Traveller row={row} /> : numberAt(row, i)}
          </button>
        );
      })}
      <div
        className={`end${p.lock[row] ? ' x' : ''}`}
        role="img"
        aria-label={p.lock[row] ? 'Closed by you' : state.locked[row] ? 'Closed' : 'Open'}
      >
        <Flag />
      </div>
    </div>
  );
}

function Misses({ player }: { player: Player }) {
  return (
    <div className="misses" role="img" aria-label={`${player.misses} of 4 misses`}>
      Misses, −5 each
      {[0, 1, 2, 3].map((k) => (
        <i key={k} className={k < player.misses ? 'x' : undefined}>
          {k < player.misses ? '×' : ''}
        </i>
      ))}
    </div>
  );
}

const takesMiss = ({ state, me }: Pick<Props, 'state' | 'me'>) =>
  state.phase === 'color' && !state.players[me]!.used;

function Table(props: Props) {
  const { state, me, people, moves, act } = props;
  const mine = state.players[me]!;
  const roll = moves.find((m) => m.t === 'roll');
  const skip = moves.find((m) => m.t === 'skip');
  return (
    <>
      <OtherPlayers {...props} />
      <Dice {...props} />
      <div className="controls">
        {roll && (
          <button type="button" className="btn main" onClick={() => act(roll)}>
            Roll dice
          </button>
        )}
        {skip && (
          <button type="button" className="btn" onClick={() => act(skip)}>
            {takesMiss(props) ? 'Take a miss' : 'Skip'}
          </button>
        )}
      </div>
      <section className="sheet" aria-label="Your sheet">
        <div className="who">
          <Chip seat={me} name={people[me]!.name} />
          <b>{people[me]!.name}</b>
          <span>Points {signed(points(mine))}</span>
        </div>
        {ROWS.map((name, row) => (
          <Lane key={name} {...props} row={row} />
        ))}
        <Misses player={mine} />
      </section>
    </>
  );
}

function motion(from: State, to: State): Motion {
  if (to.rolls !== from.rolls) return { sound: 'dice', hold: 650 };
  if (to.note?.t === 'close') return { sound: 'good' };
  if (to.note?.t === 'mark') return { sound: 'pen' };
  return {};
}

function log({ note, phase, players }: State, people: Props['people']): string {
  const name = (seat: Seat) => people[seat]?.name ?? '';
  if (phase === 'over') {
    return players.some((p) => p.misses >= 4)
      ? 'Four misses end the game.'
      : 'Two closed lines end the game.';
  }
  if (!note) return '';
  switch (note.t) {
    case 'roll':
      return `${name(note.seat)} rolled. The white dice make ${note.sum}.`;
    case 'mark':
      return `${name(note.seat)} marked ${ROWS[note.row]!.toLowerCase()} ${numberAt(note.row, note.i)}.`;
    case 'close':
      return `${name(note.seat)} closed the ${ROWS[note.row]!.toLowerCase()} line.`;
    case 'miss':
      return `${name(note.seat)} marked nothing and took a miss.`;
  }
}

export const view: GameView<State, Move> = {
  Table,
  motion,
  log,
  prompt({ state }) {
    if (state.phase === 'roll') return 'Your roll';
    if (state.phase === 'color') return 'Add a white die to a coloured one, or skip';
    const [a, b] = state.dice!.white;
    const sum = a + b;
    return `Mark ${sum === 8 || sum === 11 ? 'an' : 'a'} ${sum}, or skip`;
  },
};
