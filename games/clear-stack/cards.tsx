/* An original deck: the layers on a card count up to its number. An any card has every layer and a star. */
import { ANY } from './rules.ts';

const PAPER = '#fffaf1';
const NAVY = '#22304f';
const INK = '#1b2747';
const CORAL = '#ff9d6e';
const TEAL = '#5fb8b0';

const tone = (v: number) => `hsl(${168 + v * 7} ${46 + v * 2}% ${70 - v * 3.2}%)`;
const layers = (n: number) => Array.from({ length: n }, (_, k) => k);
const layer = (k: number) => ({ x: 6, y: 124 - k * 10, width: 88, height: 8 });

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
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={NAVY} />
      {layers(12).map((k) => (
        <rect key={k} {...layer(k)} fill={tone(k + 1)} opacity=".55" />
      ))}
      <circle cx="50" cy="70" r="36" fill={NAVY} />
      {layers(6).map((k) => (
        <rect
          key={k}
          x="22"
          y="65"
          width="56"
          height="10"
          rx="5"
          transform={`rotate(${k * 30} 50 70)`}
          fill={CORAL}
        />
      ))}
    </svg>
  );
}

function Figure({ v, x, y, size, edge }: { v: number; x: number; y: number; size: number; edge: number }) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fill={INK}
      stroke={PAPER}
      strokeWidth={edge}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {v}
    </text>
  );
}

/** `v` is null for a face-down card. */
export function Face({ v }: { v: number | null }) {
  if (v === null) return <Back />;
  if (v === ANY) return <Any />;
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      {layers(v).map((k) => (
        <rect key={k} {...layer(k)} rx="1.5" fill={tone(v)} />
      ))}
      <Figure v={v} x={v > 9 ? 20 : 16} y={28} size={26} edge={6} />
      <Figure v={v} x={50} y={100} size={v > 9 ? 62 : 72} edge={11} />
    </svg>
  );
}
