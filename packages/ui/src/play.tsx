import type { Person, Snapshot } from '@tabletop/engine/session';
import { useEffect } from 'react';
import { Chip } from './chip.tsx';
import type { GameView, Instruction } from './game-view.ts';
import { Stage } from './stage.tsx';
import { type AnySession, useSession } from './use-session.ts';

interface Props {
  session: AnySession;
  view: GameView<unknown, unknown>;
}

function names(people: Person[], seats: number[]) {
  return seats.map((seat) => people[seat]?.name).join(', ');
}

/** The last cards have landed, and the scores are on the screen. */
function showsScores({ state, settled, winners }: Snapshot<unknown, unknown>, view: Props['view']): boolean {
  return settled && (!!winners || !!(state && view.nextRound?.(state)));
}

function headline(snap: Snapshot<unknown, unknown>, view: Props['view']): string | Instruction {
  const { state, winners, people, me, missing, moves, turn } = snap;
  if (winners) return `${winners.length > 1 ? 'Tied for the win' : 'Winner'}: ${names(people, winners)}`;
  if (!snap.linked) return 'Connection lost. Reconnecting…';
  if (view.nextRound?.(state)) return view.headline?.(state, people) ?? 'The round is over';
  if (moves.length) return view.prompt({ state, me, people, moves });
  if (missing.length) return `${names(people, missing)} lost the connection`;
  const alert = view.alert?.(state, people, me);
  if (alert) return alert;
  // This player's own step is still playing, or the host has to answer, or it is nobody's turn.
  if (!turn.length || turn.includes(me)) return ' ';
  return view.headline?.(state, people) ?? `Waiting for ${names(people, turn)}`;
}

/** What to do now, and what just happened. */
function Message({ session, view, own }: Props & { own?: Instruction | undefined }) {
  const snap = useSession(session);
  if (!snap.state) return null;
  const mine = snap.moves.length > 0 && !snap.winners;
  const urgent = !!view.alert?.(snap.state, snap.people, snap.me);
  const text = (snap.moves.length > 0 && own) || headline(snap, view);
  const { do: what, hint } = typeof text === 'string' ? { do: text, hint: '' } : text;
  return (
    <div className={`prompt${mine ? ' mine' : ''}${urgent ? ' urgent' : ''}`} role="status">
      <p className="do">{what}</p>
      {hint && <p className="hint">{hint}</p>}
      <p className={hint ? 'log unseen' : 'log'}>{view.log(snap.state, snap.people)}</p>
      {snap.missing.length > 0 && (
        <button type="button" className="btn" onClick={() => session.fillIn()}>
          Let the computer play
        </button>
      )}
    </div>
  );
}

/** The message above the table. */
export function Prompt({ session, view }: Props) {
  const snap = useSession(session);
  if (!snap.state || snap.covered) return null;
  if (view.promptInTable && !showsScores(snap, view)) return null;
  return <Message session={session} view={view} />;
}

/** Hides the cards while the phone goes to the next player. */
function Cover({ session, name }: { session: AnySession; name: string }) {
  const { step } = useSession(session);
  // Nothing moves behind the cover.
  useEffect(() => session.played(step), [session, step]);
  return (
    <div className="cover">
      <h2>Next: {name}</h2>
      <p>Pass the phone, then show the cards.</p>
      <button type="button" className="btn main" onClick={() => session.uncover()}>
        Show my cards
      </button>
    </div>
  );
}

export function PlayTable({ session, view }: Props) {
  const snap = useSession(session);
  const { state, me, people, moves, step, scene } = snap;
  if (!state) return null;
  if (snap.covered) return <Cover session={session} name={people[me]!.name} />;
  return (
    <Stage state={state} step={step} scene={scene} motion={view.motion} onPlayed={session.played}>
      <view.Table
        state={state}
        me={me}
        people={people}
        moves={moves}
        act={(move) => session.act(move)}
        prompt={(own) => !showsScores(snap, view) && <Message session={session} view={view} own={own} />}
      />
    </Stage>
  );
}

export function ScoreSheet({ session }: { session: AnySession }) {
  const { score, people } = useSession(session);
  if (!score) return null;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {score.head.map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {score.rows.map((row) => (
            <tr key={row.seat} className={row.win ? 'win' : undefined}>
              <th scope="row">
                <Chip seat={row.seat} name={people[row.seat]?.name ?? ''} />
                {people[row.seat]?.name}
              </th>
              {row.cells.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The scores between rounds and at the end, with the button to go on. */
export function Result({ session, view }: Props) {
  const snap = useSession(session);
  if (!snap.state || snap.covered) return null;
  const next = view.nextRound?.(snap.state) ?? null;
  // The last cards land first. The scores take their room.
  if (!showsScores(snap, view)) return null;
  const wins = snap.people.filter((p) => p.wins > 0);
  return (
    <section className="result" aria-label="Scores">
      {view.Standings ? (
        <view.Standings state={snap.state} people={snap.people} />
      ) : (
        <ScoreSheet session={session} />
      )}
      {snap.winners && wins.length > 0 && (
        <p className="log">Games won: {wins.map((p) => `${p.name} ${p.wins}`).join(', ')}</p>
      )}
      <button
        type="button"
        className="btn main"
        disabled={!snap.winners && !snap.moves.length}
        onClick={() => (snap.winners ? session.again() : session.act(next))}
      >
        {snap.winners ? 'Play again' : 'Next round'}
      </button>
    </section>
  );
}
