/* An original deck: each suit has its own emblem and colour, crowns are gold on night blue, blanks are empty. */
import { BLANK, CROWN, SUITS, type TrickCard } from './rules.ts';

const INK = ['#c06a00', '#5a45c8', '#0b7a52', '#cf3a2a'];
/** The suit colours that read on the dark table. */
const GLOW = ['#ffb04a', '#a99bff', '#62d6a4', '#ff8d7c'];
const PAPER = '#fffaf0';

/** Drawn around 0,0 in a 20-unit box. */
const EMBLEMS = [
  <>
    <circle r="5" />
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
      <path key={a} transform={`rotate(${a})`} d="M-1.6-6.8L0-10.5 1.6-6.8Z" />
    ))}
  </>,
  <path d="M3.5-9.5A9.8 9.8 0 1 0 9 4 8 8 0 0 1 3.5-9.5Z" />,
  <>
    <path d="M0-10.5C9-5 8 5 .9 8V11H-.9V8C-8 5-9-5 0-10.5Z" />
    <path d="M0-6V8" stroke={PAPER} strokeWidth="1" fill="none" />
  </>,
  <path d="M1-11C2-5 8-3 7 4 6 9 3 10.5 0 10.5S-7 9-7 3C-7-1-4-2-4-6-1-5 0-3 0-1 2-4 2-7 1-11Z" />,
];

/** A real minus sign, which is as wide as the digits. */
export const signed = (v: number) => String(v).replace('-', '−');

export function cardName({ s, v }: TrickCard) {
  if (v === CROWN) return 'Crown';
  if (v === BLANK) return 'Blank';
  return `${SUITS[s!]} ${v}`;
}

export function SuitIcon({ s }: { s: number }) {
  return (
    <svg viewBox="-12 -12 24 24" fill={GLOW[s]} aria-hidden="true">
      {EMBLEMS[s]}
    </svg>
  );
}

function Emblem({ s, x, y, scale }: { s: number; x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill={INK[s]}>
      {EMBLEMS[s]}
    </g>
  );
}

function Crown() {
  return (
    <>
      <rect x="5" y="5" width="90" height="130" rx="5" fill="none" stroke="#f0c45a" strokeWidth="1.5" />
      <g fill="#f0c45a">
        <path d="M20 88L14 50 34 66 50 38 66 66 86 50 80 88Z" />
        <rect x="20" y="92" width="60" height="8" rx="2" />
        <circle cx="14" cy="47" r="4" />
        <circle cx="50" cy="34" r="5" />
        <circle cx="86" cy="47" r="4" />
      </g>
    </>
  );
}

function Blank() {
  return (
    <>
      <rect
        x="5"
        y="5"
        width="90"
        height="130"
        rx="5"
        fill="none"
        stroke="#7b7a80"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      <circle cx="50" cy="70" r="20" fill="none" stroke="#6b6a72" strokeWidth="5" />
    </>
  );
}

function Suited({ s, v }: { s: number; v: number }) {
  const corner = (
    <>
      <text x="17" y="27" fontSize="24" fill={INK[s]}>
        {v}
      </text>
      <Emblem s={s} x={17} y={41} scale={0.7} />
    </>
  );
  return (
    <>
      {corner}
      <g transform="rotate(180 50 70)">{corner}</g>
      <circle cx="50" cy="70" r="30" fill={INK[s]} opacity=".13" />
      <Emblem s={s} x={50} y={70} scale={2.5} />
    </>
  );
}

/** Only for cards this screen may see. */
export function Face({ card: { s, v } }: { card: TrickCard }) {
  const paper = v === CROWN ? '#1a1730' : v === BLANK ? '#d9d6cf' : PAPER;
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="8" fill={paper} />
      {v === CROWN ? <Crown /> : v === BLANK ? <Blank /> : <Suited s={s!} v={v!} />}
    </svg>
  );
}
