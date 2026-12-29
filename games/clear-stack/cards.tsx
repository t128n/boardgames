/* An original deck: a bird on a stack of books. The books count up to the number, and each third of the way has its
   own colour. The any card is the bird itself. */
import { ANY } from './rules.ts';

const PAPER = '#fffaf1';
const NAVY = '#22304f';
const INK = '#1b2747';
const CORAL = '#ff9d6e';
const TEAL = '#5fb8b0';

const layers = (n: number) => Array.from({ length: n }, (_, k) => k);
/** 1 to 4, 5 to 8 and 9 to 12: the wall, and the books on it. */
const GROUPS = [
  { wall: '#8fd6cc', books: ['#0f6f70', '#1c8b86', '#0b5559'] },
  { wall: '#ffc879', books: ['#c4551b', '#de7327', '#9c3e10'] },
  { wall: '#c3b0f2', books: ['#4d349e', '#6a4fc4', '#38237c'] },
];
/** How far each book sticks out, so the stack looks piled by hand. */
const SHIFT = [0, 4, -3, 2, -4, 3, -1, 4, -4, 1, -3, 2];

function Bird({ x, y, scale, body = CORAL }: { x: number; y: number; scale: number; body?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-3 0V-4M3 0V-4" stroke={INK} strokeWidth="1.5" />
      <path d="M-10-10L-20-15-17-7Z" fill="#d9612f" />
      <path d="M-12-9Q-12-21 0-21 4-29 11-27 18-25 17-16 15-3 1-3-10-3-12-9Z" fill={body} />
      <path d="M-8-12Q-2-19 6-12 1-5-8-12Z" fill="#d9612f" />
      <path d="M17-21L24-18 16.5-16Z" fill="#ffd34d" />
      <circle cx="11.5" cy="-20.5" r="1.8" fill={INK} />
    </g>
  );
}

function Back() {
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      <rect x="6" y="6" width="88" height="128" rx="5" fill={NAVY} />
      {layers(6).map((k) => (
        <rect
          key={k}
          x={18 + k * 4}
          y={96 - k * 12}
          width={64 - k * 8}
          height="8"
          rx="2"
          fill={k % 2 ? CORAL : TEAL}
        />
      ))}
    </svg>
  );
}

function Any() {
  const colours = ['#1c8b86', '#de7327', '#6a4fc4'];
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      <svg x="5" y="5" width="90" height="130" viewBox="5 5 90 130" aria-hidden="true">
        <rect x="5" y="5" width="90" height="130" rx="6" fill={NAVY} />
        {layers(12).map((k) => (
          <path
            key={k}
            d="M50 66L38-40H62Z"
            transform={`rotate(${k * 30} 50 66)`}
            fill={colours[k % 3]}
            opacity=".9"
          />
        ))}
        <circle cx="50" cy="66" r="33" fill={PAPER} />
      </svg>
      <Bird x={48} y={91} scale={1.9} />
    </svg>
  );
}

/** `v` is null for a face-down card. The number sits at the top, where a fanned pile still shows it. */
export function Face({ v }: { v: number | null }) {
  if (v === null) return <Back />;
  if (v === ANY) return <Any />;
  const { wall, books } = GROUPS[Math.floor((v - 1) / 4)]!;
  const top = 129 - v * 5.4;
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      <rect x="5" y="5" width="90" height="130" rx="6" fill={wall} />
      <path d="M5 129H95Q95 135 89 135H11Q5 135 5 129Z" fill={books[2]} />
      {layers(v).map((k) => (
        <g key={k} transform={`translate(${SHIFT[k]} ${123.6 - k * 5.4})`}>
          <rect x="22" width="56" height="5" rx="1" fill={books[k % 3]} />
          <rect x="70" y="1" width="8" height="3" fill={PAPER} />
        </g>
      ))}
      <Bird x={80 - (v > 9 ? 10 : 14)} y={top + 0.4} scale={v > 9 ? 0.62 : 0.85} />
      <text x="50" y="45" fontSize="48" fill={INK}>
        {v}
      </text>
    </svg>
  );
}
