/* An original deck: each suit fills its cards with its colour. The three highest have a face, the Crown is a king
   and the Blank is a ghost, who wins nothing. */
import { BLANK, CROWN, SUITS, type TrickCard } from './rules.ts';

const INK = ['#b96200', '#5340bd', '#08704a', '#c23325'];
const SHADE = ['#9a4f00', '#402f9c', '#055a3b', '#9d2318'];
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

/** Where the face goes on each emblem of a court card, and how large the emblem is. */
const COURT = [
  { scale: 2.9, y: 70, eyes: [44, 56], face: 70 },
  { scale: 3, y: 70, eyes: [31, 41], face: 72 },
  { scale: 2.9, y: 70, eyes: [43, 57], face: 68 },
  { scale: 2.9, y: 70, eyes: [43, 57], face: 82 },
];

function Court({ s }: { s: number }) {
  const { scale, y, eyes, face } = COURT[s]!;
  const [left, right] = eyes as [number, number];
  const middle = (left + right) / 2;
  return (
    <>
      <circle cx="50" cy="70" r="37" fill="#ffd76a" />
      <circle cx="50" cy="70" r="33" fill={PAPER} />
      <Emblem s={s} x={50} y={y} scale={scale} />
      {s === 2 && <path d="M50 52V92" stroke={INK[s]} strokeWidth="5" />}
      <g fill={PAPER}>
        <ellipse cx={left} cy={face - 3} rx="2.4" ry="3.2" />
        <ellipse cx={right} cy={face - 3} rx="2.4" ry="3.2" />
      </g>
      <path
        d={`M${middle - 5} ${face + 3}Q${middle} ${face + 9} ${middle + 5} ${face + 3}`}
        fill="none"
        stroke={PAPER}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </>
  );
}

function Crown() {
  return (
    <>
      <rect x="5" y="5" width="90" height="130" rx="6" fill="#1a1c4e" />
      <g stroke="#f0c45a" strokeWidth="2" opacity=".5">
        {Array.from({ length: 24 }, (_, k) => (
          <path key={k} d="M50 28V38" transform={`rotate(${k * 15} 50 74)`} />
        ))}
      </g>
      <path d="M18 135Q20 104 50 104T82 135Z" fill="#c23325" />
      <path d="M36 106Q50 128 64 106L58 100H42Z" fill="#fffaf0" />
      <circle cx="50" cy="78" r="25" fill="#ffd9a8" />
      <path d="M25 80Q24 116 50 118T75 80Q66 88 50 84T25 80Z" fill="#fffaf0" />
      <g fill="#1a1c4e">
        <circle cx="41" cy="74" r="3" />
        <circle cx="59" cy="74" r="3" />
        <path d="M43 95Q50 101 57 95Z" />
      </g>
      <g fill="#f0c45a">
        <path d="M24 64L18 32 35 46 50 26 65 46 82 32 76 64Q50 56 24 64Z" />
        <circle cx="18" cy="30" r="4" />
        <circle cx="50" cy="23" r="5" />
        <circle cx="82" cy="30" r="4" />
      </g>
      <circle cx="50" cy="50" r="4" fill="#c23325" />
    </>
  );
}

function Blank() {
  return (
    <>
      <rect x="5" y="5" width="90" height="130" rx="6" fill="#aeb4c4" />
      <path d="M5 112Q50 96 95 112V129Q95 135 89 135H11Q5 135 5 129Z" fill="#969db0" />
      <path d="M22 116V66Q22 32 50 32T78 66V116L68.7 107 59.3 116 50 107 40.7 116 31.3 107Z" fill="#fffaf0" />
      <g fill="#3a4157">
        <ellipse cx="40" cy="66" rx="4.5" ry="6.5" />
        <ellipse cx="60" cy="66" rx="4.5" ry="6.5" />
        <ellipse cx="50" cy="84" rx="5" ry="6" />
      </g>
    </>
  );
}

const SPOTS = [
  [82, 26],
  [68, 17],
  [84, 47],
  [18, 114],
  [32, 123],
  [16, 93],
] as const;

function Suited({ s, v }: { s: number; v: number }) {
  const corner = (
    <text x={v > 9 ? 21 : 17} y="30" fontSize="26" fill={PAPER}>
      {v}
    </text>
  );
  return (
    <>
      <rect x="5" y="5" width="90" height="130" rx="6" fill={INK[s]} />
      <g fill={SHADE[s]}>
        {SPOTS.map(([x, y]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(.55)`}>
            {EMBLEMS[s]}
          </g>
        ))}
      </g>
      {corner}
      <g transform="rotate(180 50 70)">{corner}</g>
      {v > 10 ? (
        <Court s={s} />
      ) : (
        <>
          <circle cx="50" cy="70" r="32" fill={PAPER} />
          <Emblem s={s} x={50} y={70} scale={2.3} />
        </>
      )}
    </>
  );
}

export function Back() {
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      <rect x="5" y="5" width="90" height="130" rx="6" fill="#1a1c4e" />
      <rect x="12" y="12" width="76" height="116" rx="4" fill="none" stroke="#f0c45a" strokeWidth="2" />
      {EMBLEMS.map((_, s) => (
        <g key={s} fill="#f0c45a" transform={`translate(${s % 2 ? 67 : 33} ${s < 2 ? 46 : 94}) scale(1.1)`}>
          {EMBLEMS[s]}
        </g>
      ))}
    </svg>
  );
}

/** Only for cards this screen may see. */
export function Face({ card: { s, v } }: { card: TrickCard }) {
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      {v === CROWN ? <Crown /> : v === BLANK ? <Blank /> : <Suited s={s!} v={v!} />}
    </svg>
  );
}
