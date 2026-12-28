/* An original deck: each number has its own colour, and the darker colour fills the card higher as it grows. */
const PAPER = '#fff8ee';
const DARK = '#2a1530';
const HUES: [string, string][] = [
  ['#fffdf8', '#efe3d3'],
  ['#e3d4fb', '#cbb2f4'],
  ['#d9bcf6', '#bf95ec'],
  ['#dda6ee', '#c67fdf'],
  ['#ea9be0', '#d871c9'],
  ['#f58fc6', '#e566a9'],
  ['#e2559a', '#c43a80'],
  ['#e64c78', '#c4325d'],
  ['#ea5550', '#c73a36'],
  ['#e8632d', '#c24a18'],
  ['#cc5418', '#a43f0c'],
  ['#a9431a', '#83300e'],
  ['#7d2f1c', '#5a1d0f'],
];
const STAR = 'M0-10L2.6-3.2 9.5-3.1 4 1.2 5.9 8.1 0 4.1-5.9 8.1-4 1.2-9.5-3.1-2.6-3.2Z';

/** A real minus sign, which is as wide as the digits. */
export const signed = (v: number) => String(v).replace('-', '−');

function Back() {
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      <svg x="6" y="6" width="88" height="128" viewBox="0 0 88 128" aria-hidden="true">
        <rect width="88" height="128" rx="5" fill="#4a2058" />
        <path d="M0 0H44A44 44 0 0 1 0 44Z" fill="#ff7a3d" />
        <path d="M88 128H44A44 44 0 0 1 88 84Z" fill="#ff7a3d" />
        <path d="M88 0V44A44 44 0 0 1 44 0Z" fill="#d9489b" />
        <path d="M0 128V84A44 44 0 0 1 44 128Z" fill="#d9489b" />
        <circle cx="44" cy="64" r="25" fill={PAPER} />
        <path d="M19 64A25 25 0 0 0 69 64Z" fill="#ffb27a" />
        <circle cx="44" cy="64" r="10" fill="#4a2058" />
      </svg>
    </svg>
  );
}

function Figure({ v, x, y, size, width }: { v: number; x: number; y: number; size: number; width: number }) {
  const text = signed(v);
  const squeezed = text.length > 1 ? { textLength: width, lengthAdjust: 'spacingAndGlyphs' } : {};
  return (
    <text x={x} y={y} fontSize={size} {...squeezed}>
      {text}
    </text>
  );
}

/** Tells a 6 from a 9 whichever way up the card is. */
function Underline({ v, y, width }: { v: number; y: number; width: number }) {
  if (v !== 6 && v !== 9) return null;
  return <rect x={50 - width / 2} y={y} width={width} height={width / 7} rx={width / 14} />;
}

/** `v` is null for a face-down card. Small cards show only a large number. */
export function Face({ v }: { v: number | null }) {
  if (v === null) return <Back />;
  const [light, dark] = v < 0 ? [DARK, '#43234c'] : HUES[v]!;
  const ink = v < 0 ? '#ffc247' : v < 6 ? DARK : '#fff';
  const level = v < 0 ? 112 : v === 0 ? 140 : 128 - v * 9.2;
  const corner = <Figure v={v} x={v < 0 || v > 9 ? 18 : 14} y={24} size={18} width={20} />;
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      <svg x="5" y="5" width="90" height="130" viewBox="5 5 90 130" aria-hidden="true">
        <rect x="5" y="5" width="90" height="130" rx="6" fill={light} />
        <path d={`M0 ${level}Q25 ${level - 13} 50 ${level}T100 ${level}V140H0Z`} fill={dark} />
      </svg>
      <g fill={ink}>
        <g className="full">
          {corner}
          <g transform="rotate(180 50 70)">{corner}</g>
          <Figure v={v} x={50} y={92} size={64} width={66} />
          <Underline v={v} y={99} width={34} />
          {v < 0 && <path transform={`translate(${v === -1 ? 50 : 39} 113)`} d={STAR} />}
          {v === -2 && <path transform="translate(61 113)" d={STAR} />}
        </g>
        <g className="big">
          <Figure v={v} x={50} y={98} size={80} width={80} />
          <Underline v={v} y={107} width={44} />
        </g>
      </g>
    </svg>
  );
}
