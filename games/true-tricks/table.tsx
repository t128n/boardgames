import { last, type Seat } from '@tabletop/engine';
import { Chip, type Flight, type GameView, type Motion, type TableProps } from '@tabletop/ui';
import type { CSSProperties } from 'react';
import { Back, cardName, Face, SuitIcon, signed } from './cards.tsx';
import { type Move, type Player, type State, SUITS, type TrickCard, winning } from './rules.ts';

type Props = TableProps<State, Move>;

const PER_ROW = 7;

/** Where a player's cards come from and go to on the table. */
const seatPlace = (seat: Seat) => `seat-${seat}`;
const trickPlace = (seat: Seat) => `trick-${seat}`;
const roundOver = (state: State) => state.phase === 'paused' || state.phase === 'over';
const trickFull = (state: State) => state.trick.length === state.players.length;
const taker = (state: State) => state.trick[winning(state.trick, state.trump)]!.seat;

/** A name for each card in a hand that survives the others leaving. Crowns and blanks repeat, so count them. */
function handKeys(hand: TrickCard[]): string[] {
  const seen = new Map<string, number>();
  return hand.map(({ s, v }) => {
    const card = `card-${s}-${v}`;
    const copy = seen.get(card) ?? 0;
    seen.set(card, copy + 1);
    return `${card}-${copy}`;
  });
}

/** The bid and the tricks won, coloured once it is clear whether the bid holds. */
function Tally({ player: { bid, won }, over }: { player: Player; over: boolean }) {
  const off = bid !== null && (over ? won !== bid : won > bid);
  const mark = off ? ' off' : over && won === bid ? ' hit' : '';
  return (
    <span className={`tally${mark}`}>
      <b>{won}</b>
      {bid === null ? ' won' : ` of ${bid}`}
    </span>
  );
}

function OtherPlayers({ state, me, people }: Props) {
  const count = state.players.length;
  const over = roundOver(state);
  return (
    <section className="others" aria-label="Other players">
      {Array.from({ length: count - 1 }, (_, k) => (me + 1 + k) % count).map((seat) => {
        const p = state.players[seat]!;
        const now = seat === state.current && !over && !trickFull(state);
        return (
          <div key={seat} className={`player${now ? ' now' : ''}`}>
            <span className="spot" data-k={seatPlace(seat)} />
            <div className="who">
              <Chip seat={seat} name={people[seat]!.name} />
              <b>{people[seat]!.name}</b>
              <span className="tally">{signed(p.score)}</span>
            </div>
            {p.bid === null && !over ? (
              <span className="tally">{seat === state.dealer ? 'Dealer' : 'No bid yet'}</span>
            ) : (
              <Tally player={p} over={over} />
            )}
          </div>
        );
      })}
    </section>
  );
}

function Middle({ state, people }: Props) {
  const { turned, trump, trick } = state;
  const best = trick.length ? winning(trick, trump) : -1;
  return (
    <div className="mid">
      <div className="turned">
        {turned ? (
          <span className="deck">
            <span className="card" aria-hidden="true" data-k="deck">
              <Back />
            </span>
            <span
              className="card"
              role="img"
              aria-label={`Turned card: ${cardName(turned)}`}
              data-k="turned"
              data-face={`${state.round} ${cardName(turned)}`}
            >
              <Face card={turned} />
            </span>
          </span>
        ) : (
          <span className="none" data-k="turned" />
        )}
        {trump === null ? 'No trump' : `Trump: ${SUITS[trump]}`}
      </div>
      <section
        className="trick"
        aria-label="Trick"
        style={{ '--seats': state.players.length } as CSSProperties}
      >
        {trick.map(({ seat, card }, i) => (
          <div key={seat} className={`laid${i === best ? ' best' : ''}`}>
            <span className="card" role="img" aria-label={cardName(card)} data-k={trickPlace(seat)}>
              <Face card={card} />
            </span>
            <span>{people[seat]!.name}</span>
          </div>
        ))}
      </section>
    </div>
  );
}

function Picks({ moves, act }: Props) {
  const picks = moves.filter((m) => 'n' in m);
  if (!picks.length) return null;
  return (
    <div className={`picks${picks[0]!.t === 'trump' ? ' suits' : ''}`}>
      {picks.map((move) => (
        <button
          key={move.n}
          type="button"
          className="btn"
          aria-label={move.t === 'bid' ? `Bid ${move.n}` : undefined}
          onClick={() => act(move)}
        >
          {move.t === 'bid' ? (
            move.n
          ) : (
            <>
              <SuitIcon s={move.n} />
              {SUITS[move.n]}
            </>
          )}
        </button>
      ))}
    </div>
  );
}

function Hand({ state, me, moves, act }: Props) {
  const { hand } = state.players[me]!;
  const keys = handKeys(hand);
  const playing = moves.some((m) => m.t === 'play');
  const rows = Math.max(1, Math.ceil(hand.length / PER_ROW));
  const size = Math.ceil(hand.length / rows);
  return (
    <section className={`hand${playing ? ' play' : ''}`} aria-label="Your hand">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="fan">
          {hand.slice(row * size, (row + 1) * size).map((card, k) => {
            const i = row * size + k;
            const move = moves.find((m) => m.t === 'play' && m.i === i);
            return (
              <span key={keys[i]}>
                <button
                  type="button"
                  className="card"
                  aria-label={cardName(card)}
                  disabled={!move}
                  onClick={move && (() => act(move))}
                  data-k={keys[i]}
                >
                  <Face card={card} />
                </button>
              </span>
            );
          })}
        </div>
      ))}
    </section>
  );
}

function Table(props: Props) {
  const { state, me, people } = props;
  const mine = state.players[me]!;
  return (
    <>
      <OtherPlayers {...props} />
      <Middle {...props} />
      <Picks {...props} />
      <div className="who me">
        <span className="spot" data-k={seatPlace(me)} />
        <Chip seat={me} name={people[me]!.name} />
        <b>{people[me]!.name}</b>
        <Tally player={mine} over={roundOver(state)} />
        <span className="tally">Score {signed(mine.score)}</span>
      </div>
      <Hand {...props} />
    </>
  );
}

function motion(from: State, to: State): Motion {
  if (to.round !== from.round) {
    const flights = to.players.flatMap((p) =>
      handKeys(p.hand).flatMap((key, i): Flight[] =>
        p.hand[i]!.v === null ? [] : [{ from: 'deck', to: key, show: 'in', turns: true, delay: i * 45 }],
      ),
    );
    return { flights, sound: 'shuffle' };
  }
  if (to.trick.length > from.trick.length) {
    const { seat, card } = last(to.trick);
    const { hand } = from.players[seat]!;
    // Only the hand on this screen has known cards. Of two equal cards, the last copy's name is the one that goes.
    const held = handKeys(hand).findLast((_, i) => hand[i]!.s === card.s && hand[i]!.v === card.v);
    const flights: Flight[] = [{ from: held ?? seatPlace(seat), to: trickPlace(seat), show: 'in' }];
    return trickFull(to) ? { flights, hold: 1100 } : { flights };
  }
  if (from.trick.length && !to.trick.length) {
    const winner = seatPlace(taker(from));
    const flights = from.trick.map(
      ({ seat }): Flight => ({ from: trickPlace(seat), to: winner, show: 'out' }),
    );
    return { flights, sound: 'good' };
  }
  return {};
}

function log(state: State, people: Props['people']): string {
  const name = (seat: Seat) => people[seat]?.name ?? '';
  const { note } = state;
  if (state.phase === 'over') return 'The last round is done.';
  if (state.phase === 'paused') return `Round ${state.round} is over.`;
  if (trickFull(state)) return `${name(taker(state))} took the trick.`;
  switch (note.t) {
    case 'deal':
      return `Round ${note.n} of ${state.rounds}. ${name(note.seat)} dealt.`;
    case 'trump':
      return `${name(note.seat)} chose ${SUITS[note.n]!.toLowerCase()} as trump.`;
    case 'bid':
      return `${name(note.seat)} bid ${note.n}.`;
    case 'taken':
      return `${name(note.seat)} took the trick.`;
    case 'play': {
      const card = cardName(note.card).toLowerCase();
      return `${name(note.seat)} played ${note.card.s === -1 ? `a ${card}` : card}.`;
    }
  }
}

export const view: GameView<State, Move> = {
  Table,
  motion,
  log,
  prompt({ state }) {
    if (state.phase === 'trump') return 'Choose the trump suit';
    return state.phase === 'bid' ? 'How many tricks will you take?' : 'Play a card';
  },
  nextRound: (state) => (state.phase === 'paused' ? { t: 'next' } : null),
};
