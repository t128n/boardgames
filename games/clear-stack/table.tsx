import type { Seat } from '@tabletop/engine';
import { Chip, type Flight, type GameView, type Motion, type TableProps, useDrag } from '@tabletop/ui';
import { useState } from 'react';
import { Face } from './cards.tsx';
import { ANY, cardAt, type Move, type Player, type Source, type State } from './rules.ts';

type Props = TableProps<State, Move>;

/** How many cards of a side pile can be seen. */
const FANNED = 4;

const named = (v: number) => (v === ANY ? 'any card' : String(v));
const withArticle = (v: number) => {
  if (v === ANY) return 'an any card';
  return v === 8 || v === 11 ? `an ${v}` : `a ${v}`;
};
/** Names a source in drag and drop, such as "hand 2". */
const nameOf = (s: Source) => (s.from === 'stack' ? s.from : `${s.from} ${s.i}`);
const sourceNamed = (name: string): Source => {
  const [from, i] = name.split(' ');
  return from === 'stack' ? { from } : { from: from as 'hand' | 'pile', i: Number(i) };
};

const stackPlace = (seat: Seat) => `stack-${seat}`;
const sidePlace = (seat: Seat, i: number) => `pile-${seat}-${i}`;
const handPlace = (seat: Seat, i: number) => `hand-${seat}-${i}`;
const playerPlace = (seat: Seat) => `player-${seat}`;
const buildPlace = (i: number) => `build-${i}`;

/** What a tap or a drag does with one of my own places. */
interface Control {
  className: string;
  disabled: boolean;
  onClick?: () => void;
  'data-drag'?: string | undefined;
}

/** The top of a stack. `control` is set on my own. */
function Stack({ seat, player, control }: { seat: Seat; player: Player; control?: Control }) {
  const top = player.stack.at(-1);
  const v = top?.up ? top.v : null;
  // Keyed by height, so a card turns over in place but the one that left does not.
  const height = player.stack.length;
  const card = top && (
    <span
      key={height}
      className={`card${height > 1 ? ' deep' : ''}`}
      data-k={`top-${seat}-${height}`}
      data-face={v === null ? 'down' : String(v)}
    >
      <Face v={v} />
    </span>
  );
  const label = !top ? 'Empty stack' : v === null ? 'Face down' : named(v);
  if (!control) {
    return (
      <div role="img" aria-label={`Stack: ${label}`} className="hold" data-k={stackPlace(seat)}>
        {card || <span className="card hole" />}
      </div>
    );
  }
  return (
    <button
      type="button"
      {...control}
      className={`hold ${control.className}`}
      aria-label={`Your stack: ${label}`}
      data-k={stackPlace(seat)}
    >
      {card || <span className="card hole" />}
    </button>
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
            {/* Where a card from their hand leaves from. A card-sized place, so it flies at card size. */}
            <span className="their-hand" data-k={playerPlace(seat)} />
            <div className="who">
              <Chip seat={seat} name={people[seat]!.name} />
              <b>{people[seat]!.name}</b>
              <span role="img" aria-label={`${p.stack.length} left`}>
                {p.stack.length}
              </span>
            </div>
            <div className="line">
              <Stack seat={seat} player={p} />
              {p.piles.map((pile, i) => {
                const top = pile.at(-1);
                return top ? (
                  <span
                    key={i}
                    className="card"
                    role="img"
                    aria-label={named(top.v!)}
                    data-k={sidePlace(seat, i)}
                  >
                    <Face v={top.v} />
                  </span>
                ) : (
                  <span key={i} className="card hole" data-k={sidePlace(seat, i)} />
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

interface SharedProps {
  state: State;
  /** Set for the piles that take the picked card. */
  playOn(to: number): (() => void) | undefined;
}

function SharedPiles({ state, playOn }: SharedProps) {
  return (
    <section className="shared" aria-label="Shared piles">
      <div className="slot">
        {state.draw.length + state.done.length > 0 ? (
          <span className="card deep" role="img" aria-label="Draw pile" data-k="draw">
            <Face v={null} />
          </span>
        ) : (
          <span className="card hole" data-k="draw" />
        )}
        Draw
      </div>
      {state.build.map((pile, to) => {
        const top = pile.at(-1);
        const under = pile.at(-2);
        const onClick = playOn(to);
        return (
          <div key={to} className="slot">
            <div className="hold">
              {under && (
                <span className="card under" aria-hidden="true">
                  <Face v={under.v} />
                </span>
              )}
              <button
                type="button"
                className={`card${top ? '' : ' hole'}${onClick ? ' goal' : ''}`}
                disabled={!onClick}
                onClick={onClick}
                aria-label={`${top ? `Pile at ${pile.length}` : 'Empty pile'}, needs ${pile.length + 1}`}
                data-k={buildPlace(to)}
                data-drop={onClick && `build ${to}`}
              >
                {top ? <Face v={top.v} /> : 1}
              </button>
            </div>
            Needs {pile.length + 1}
          </div>
        );
      })}
    </section>
  );
}

function Table(props: Props) {
  const { state, me, moves, act } = props;
  const [picked, setPicked] = useState<{ source: Source; v: number | null } | null>(null);
  const mine = state.players[me]!;

  const buildsFrom = (source: Source) =>
    moves.flatMap((m) => (m.t === 'build' && nameOf(m.source) === nameOf(source) ? [m] : []));
  const asidesFrom = (source: Source) =>
    source.from === 'hand' ? moves.flatMap((m) => (m.t === 'aside' && m.i === source.i ? [m] : [])) : [];
  const playable = (source: Source) => buildsFrom(source).length + asidesFrom(source).length > 0;
  const valueAt = (source: Source) => cardAt(mine, source)?.v ?? null;

  const held = picked && playable(picked.source) && valueAt(picked.source) === picked.v ? picked : null;
  if (picked && !held) setPicked(null);
  const sel = held?.source ?? null;

  const pick = (source: Source | null) => setPicked(source && { source, v: valueAt(source) });
  const play = (move: Move | undefined) => {
    if (!move) return false;
    setPicked(null);
    act(move);
    return true;
  };
  const buildMove = (source: Source, to: number) => buildsFrom(source).find((m) => m.to === to);
  const asideMove = (source: Source, to: number) => asidesFrom(source).find((m) => m.to === to);

  useDrag({
    start: (name) => pick(sourceNamed(name)),
    drop(name, target) {
      const [kind, i] = target.split(' ');
      const source = sourceNamed(name);
      const done = play(kind === 'build' ? buildMove(source, Number(i)) : asideMove(source, Number(i)));
      if (!done) setPicked(null);
      return done;
    },
  });

  const control = (source: Source): Control => {
    const on = sel !== null && nameOf(sel) === nameOf(source);
    const can = playable(source);
    return {
      className: on ? 'on' : '',
      disabled: !can,
      onClick: () => pick(on ? null : source),
      'data-drag': can ? nameOf(source) : undefined,
    };
  };

  const pass = moves.find((m) => m.t === 'pass');

  return (
    <>
      <OtherPlayers {...props} />
      <SharedPiles
        state={state}
        playOn={(to) => {
          const move = sel && buildMove(sel, to);
          return move ? () => play(move) : undefined;
        }}
      />
      <section className="own" aria-label="Your cards">
        <div className="slot">
          <Stack seat={me} player={mine} control={control({ from: 'stack' })} />
          <b>{mine.stack.length} left</b>
        </div>
        {mine.piles.map((pile, i) => {
          const shown = pile.slice(-FANNED);
          const source: Source = { from: 'pile', i };
          const aside = sel ? asideMove(sel, i) : undefined;
          const front: Control = aside
            ? { className: 'goal', disabled: false, onClick: () => play(aside) }
            : control(source);
          const top = shown.at(-1);
          return (
            <div key={i} className="slot">
              <div className="fan" data-drop={aside && `pile ${i}`}>
                {shown.slice(0, -1).map((card, k) => (
                  <span key={k} className="card" style={{ top: `calc(${k} * var(--step))` }}>
                    <Face v={card.v} />
                  </span>
                ))}
                <button
                  type="button"
                  {...front}
                  className={`card${top ? '' : ' hole'} ${front.className}`}
                  {...(top && { style: { top: `calc(${shown.length - 1} * var(--step))` } })}
                  aria-label={top ? `Side pile ${i + 1}: ${named(top.v!)}` : `Your empty side pile ${i + 1}`}
                  data-k={sidePlace(me, i)}
                >
                  {top && <Face v={top.v} />}
                </button>
              </div>
            </div>
          );
        })}
      </section>
      <section className="hand" aria-label="Your hand">
        {mine.hand.map((card, i) => {
          const { className, ...rest } = control({ from: 'hand', i });
          return (
            <button
              key={i}
              type="button"
              {...rest}
              className={`card ${className}`}
              aria-label={`Hand card: ${card.v === null ? 'face down' : named(card.v)}`}
              data-k={handPlace(me, i)}
            >
              <Face v={card.v} />
            </button>
          );
        })}
        {pass && (
          <button type="button" className="btn main" onClick={() => play(pass)}>
            End turn
          </button>
        )}
      </section>
    </>
  );
}

/** Where a card of `seat` leaves from. Only my own screen has hand places; others have the player's box. */
function placesOf(seat: Seat, source: Source): string[] {
  if (source.from === 'stack') return [stackPlace(seat)];
  if (source.from === 'pile') return [sidePlace(seat, source.i)];
  return [handPlace(seat, source.i), playerPlace(seat)];
}

function motion(from: State, to: State): Motion {
  const { note } = to;
  const flights: Flight[] = [];

  to.build.forEach((pile, i) => {
    const before = from.build[i]!.length;
    if (pile.length > before && note?.t === 'build') {
      for (const place of placesOf(note.seat, note.source)) {
        flights.push({ from: place, to: buildPlace(i), show: 'in' });
      }
    } else if (before && !pile.length) {
      flights.push({ from: buildPlace(i), to: 'draw', show: 'out', delay: 300 });
    }
  });
  if (
    note?.t === 'aside' &&
    to.players[note.seat]!.piles[note.to]!.length > from.players[note.seat]!.piles[note.to]!.length
  ) {
    for (const place of placesOf(note.seat, { from: 'hand', i: note.i })) {
      flights.push({ from: place, to: sidePlace(note.seat, note.to), show: 'in' });
    }
  }
  // New hand cards come from the draw pile, after whatever was played.
  const lead = flights.length ? 250 : 0;
  to.players.forEach((p, seat) => {
    for (let i = from.players[seat]!.hand.length, k = 0; i < p.hand.length; i++, k++) {
      flights.push({ from: 'draw', to: handPlace(seat, i), show: 'in', turns: true, delay: lead + k * 90 });
    }
  });

  const finished = flights.some((f) => f.show === 'out');
  return { flights, hold: to.phase === 'over' ? 700 : 150, ...(finished && { sound: 'good' }) };
}

function log({ note }: State, people: Props['people']): string {
  if (!note) return '';
  if (note.t === 'stuck') return 'Nobody can move, so the shortest stack wins.';
  const name = people[note.seat]?.name ?? '';
  switch (note.t) {
    case 'build':
      if (note.finished) return `${name} finished a pile.`;
      return `${name} played ${note.any ? 'an any card as ' : ''}${note.v}.`;
    case 'aside':
      return `${name} set aside ${withArticle(note.v)}.`;
    case 'pass':
      return `${name} had no cards to set aside.`;
  }
}

export const view: GameView<State, Move> = {
  Table,
  motion,
  log,
  prompt({ moves }) {
    if (moves.some((m) => m.t === 'aside')) return 'Play a card, or set one aside to end your turn';
    return moves.length > 1 ? 'Play a card, or end your turn' : 'End your turn';
  },
};
