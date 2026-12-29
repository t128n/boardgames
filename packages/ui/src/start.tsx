import { cleanCode, type Person, type Problem, type Refusal } from '@boardgames/engine/session';
import { type ReactNode, useEffect, useState } from 'react';
import { Chip } from './chip.tsx';
import { Cross } from './icons.tsx';
import { type AnySession, useSession } from './use-session.ts';

const REFUSALS: Record<Refusal, string> = {
  full: 'That game is full.',
  started: 'That game has already started.',
  version: 'The other phone uses another version of this page. Reload it on both phones and try again.',
  removed: 'The host removed you from the game.',
  ended: 'The host ended the game.',
  elsewhere: 'This game is open in another tab or window.',
};

const PROBLEMS: Record<Problem, string> = {
  'no-such-game': 'No game found yet. Check the code, and that the other phone still has the game open.',
  'no-network': "Can't reach the other phones. Check your internet connection.",
  unsupported: "This browser can't connect to other phones.",
  slow: 'Still trying. Check that both phones are online and that the other one still has the game open.',
};

function Seat({ seat, name, children }: { seat: number; name: string; children?: ReactNode }) {
  return (
    <div className="seat">
      <Chip seat={seat} name={name} />
      {children}
    </div>
  );
}

function RemoveButton({ name, disabled, onClick }: { name: string; disabled?: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      className="btn icon"
      aria-label={`Remove ${name}`}
      disabled={disabled}
      onClick={onClick}
    >
      <Cross />
    </button>
  );
}

function OptionList({ session }: { session: AnySession }) {
  const { options } = useSession(session);
  return session.rules.options.map((option) => (
    <label key={option.id} className="option">
      {option.label}
      <select
        value={options[option.id]}
        onChange={(e) => session.setOption(option.id, Number(e.target.value))}
      >
        {option.choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    </label>
  ));
}

function Setup({ session }: { session: AnySession }) {
  const { seats } = useSession(session);
  const { min, max } = session.rules;
  const change = (index: number, part: Partial<(typeof seats)[number]>) =>
    session.setSeats(seats.map((s, i) => (i === index ? { ...s, ...part } : s)));
  return (
    <>
      <h2>Who's playing?</h2>
      <div className="seats">
        {seats.map((s, i) => (
          <Seat key={i} seat={i} name={s.name}>
            <input
              value={s.name}
              maxLength={14}
              aria-label={`Name of player ${i + 1}`}
              onChange={(e) => change(i, { name: e.target.value })}
            />
            <select
              value={s.bot ? 'bot' : 'person'}
              aria-label={`Type of player ${i + 1}`}
              onChange={(e) => change(i, { bot: e.target.value === 'bot' })}
            >
              <option value="person">Person</option>
              <option value="bot">Computer</option>
            </select>
            <RemoveButton
              name={s.name}
              disabled={seats.length <= min}
              onClick={() => session.setSeats(seats.filter((_, k) => k !== i))}
            />
          </Seat>
        ))}
      </div>
      <OptionList session={session} />
      <div className="row">
        <button
          type="button"
          className="btn"
          disabled={seats.length >= max}
          onClick={() => session.addSeat()}
        >
          Add player
        </button>
        <button type="button" className="btn main" onClick={() => session.start()}>
          Start game
        </button>
      </div>
      <div className="row or">
        <button type="button" className="btn" onClick={() => session.invite()}>
          Invite other phones
        </button>
        <button type="button" className="btn" onClick={() => session.openJoin('')}>
          Join a game
        </button>
      </div>
    </>
  );
}

function QrCode({ text }: { text: string }) {
  const [path, setPath] = useState<{ d: string; size: number } | null>(null);
  useEffect(() => {
    let current = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      if (!current) return;
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      const size = qr.getModuleCount();
      let d = '';
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
      }
      setPath({ d, size });
    });
    return () => {
      current = false;
    };
  }, [text]);
  const size = path?.size ?? 1;
  return (
    <svg
      className="qr"
      viewBox={`-3 -3 ${size + 6} ${size + 6}`}
      role="img"
      aria-label="QR code with the invite link"
    >
      <path d={path?.d ?? ''} />
    </svg>
  );
}

function ShareButton({ title, url }: { title: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    if (navigator.share) {
      // Closing the share sheet is not an error.
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      prompt('Copy this link', url);
    }
  };
  return (
    <button type="button" className="btn" onClick={share}>
      {copied ? 'Link copied' : 'Share link'}
    </button>
  );
}

function status(person: Person): string {
  if (person.kind === 'bot') return 'Computer';
  if (person.kind === 'here') return 'This phone';
  return person.away ? 'Lost connection' : 'Joined';
}

function Lobby({ session }: { session: AnySession }) {
  const { people, code, linked, problem } = useSession(session);
  const { min, max, title } = session.rules;
  const url = `${location.href.split('#')[0]}#join=${code}`;
  const missing = min - people.length;
  return (
    <>
      <h2>Invite other phones</h2>
      <div className="invite" data-ready={linked}>
        <QrCode text={url} />
        <div>
          <p>Scan this with the other phone's camera, or enter the code there.</p>
          <p className="code">{code}</p>
          <ShareButton title={title} url={url} />
        </div>
      </div>
      <p className="note" role="status">
        {problem ? PROBLEMS[problem] : linked ? '' : 'Connecting…'}
      </p>
      <div className="seats">
        {people.map((p, i) => (
          <Seat key={i} seat={i} name={p.name}>
            <b>{p.name}</b>
            <span>{status(p)}</span>
            <RemoveButton name={p.name} onClick={() => session.remove(i)} />
          </Seat>
        ))}
      </div>
      <OptionList session={session} />
      <div className="row">
        <button type="button" className="btn" onClick={() => session.leave()}>
          Back
        </button>
        <button
          type="button"
          className="btn"
          disabled={people.length >= max}
          onClick={() => session.addBot()}
        >
          Add computer
        </button>
        <button type="button" className="btn main" disabled={missing > 0} onClick={() => session.start()}>
          {missing > 0 ? `Needs ${min} players` : 'Start game'}
        </button>
      </div>
    </>
  );
}

function Join({ session }: { session: AnySession }) {
  const { role, code, joined, linked, people, problem } = useSession(session);
  const [name, setName] = useState(session.guestName);
  const [typed, setTyped] = useState(code);
  const back = (
    <button type="button" className="btn" onClick={() => session.leave()}>
      {role === 'guest' ? 'Leave' : 'Back'}
    </button>
  );
  if (role === 'guest') {
    const news = joined
      ? linked
        ? 'The game starts when the host is ready.'
        : 'Reconnecting…'
      : 'Connecting…';
    return (
      <>
        <h2>{joined ? "You're in" : `Joining ${code}`}</h2>
        <p className="note" role="status">
          {problem ? PROBLEMS[problem] : news}
        </p>
        <div className="seats">
          {people.map((p, i) => (
            <Seat key={i} seat={i} name={p.name}>
              <b>{p.name}</b>
            </Seat>
          ))}
        </div>
        <div className="row">{back}</div>
      </>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        session.join(typed, name);
      }}
    >
      <h2>Join a game</h2>
      <label className="field">
        Your name
        <input
          value={name}
          maxLength={14}
          required
          autoComplete="nickname"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="field">
        Game code
        <input
          className="code-input"
          value={typed}
          required
          minLength={6}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => setTyped(cleanCode(e.target.value))}
        />
      </label>
      <div className="row">
        {back}
        <button type="submit" className="btn main">
          Join
        </button>
      </div>
    </form>
  );
}

/** Everything before the first card: who plays, inviting other phones and joining one. */
export function Start({ session }: { session: AnySession }) {
  const { screen, refusal } = useSession(session);
  const Screen = { setup: Setup, lobby: Lobby, join: Join, game: null }[screen];
  return (
    <>
      {refusal && (
        <p className="notice" role="status">
          {REFUSALS[refusal]}
        </p>
      )}
      {Screen && <Screen session={session} />}
    </>
  );
}
