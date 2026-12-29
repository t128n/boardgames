/* An original deck, a journey into the heat: night and lake are good, valleys fine, dunes poor, volcanoes bad.
   The whole card has the colour of its group, so its worth shows before you read the number. */
const PAPER = '#fffaf0';
const INK = '#17212b';
const FIELD = [
  '#a9dcff', // lake
  ...['#9ce5af', '#82da9b', '#69cd87', '#52c075'], // valley
  ...['#ffe069', '#ffd346', '#ffc42b', '#ffb21a'], // dunes
  ...['#e5533d', '#d43a33', '#bd252b', '#9e1524'], // volcano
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
function Underline({ v, x, y, width }: { v: number; x: number; y: number; width: number }) {
  if (v !== 6 && v !== 9) return null;
  return <rect x={x - width / 2} y={y} width={width} height={width / 7} rx={width / 14} />;
}

function Night({ v }: { v: number }) {
  return (
    <>
      <path d="M81 14A15 15 0 1 0 90 38 13 13 0 0 1 81 14Z" fill="#ffd76a" />
      <g fill="#fff">
        <circle cx="42" cy="17" r="1.6" />
        <circle cx="55" cy="29" r="1.2" />
        <circle cx="15" cy="44" r="1.4" />
      </g>
      <path d="M0 116Q28 92 56 112T105 104V140H0Z" fill="#172c86" />
      <path d="M0 126Q36 108 70 122T105 118V140H0Z" fill="#0f1f66" />
      <g fill="#ffd76a">
        {(v === -1 ? [40] : [28, 54]).map((x) => (
          <path key={x} transform={`translate(${x} 112) scale(.95)`} d={STAR} />
        ))}
      </g>
    </>
  );
}

function Lake() {
  return (
    <>
      <circle cx="74" cy="28" r="12" fill="#fff" />
      <path d="M0 102L22 84 40 98 62 80 105 104V112H0Z" fill="#6aa9d8" />
      <path d="M0 104H105V140H0Z" fill="#2e7dbd" />
      <path
        d="M18 114H48M56 114H70M30 123H64M12 131H40"
        stroke="#bfe5ff"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </>
  );
}

const HILLS = [
  { x: 24, y: 112, r: 34 },
  { x: 80, y: 106, r: 32 },
  { x: 52, y: 118, r: 36 },
  { x: 96, y: 124, r: 34 },
];
const GREENS = ['#4aa866', '#37935a', '#267c4b', '#1c6a41'];

function Valley({ v }: { v: number }) {
  return (
    <>
      <circle cx="78" cy="25" r="10" fill="#fdf6c9" />
      {HILLS.slice(0, v).map(({ x, y, r }, k) => (
        <g key={x} fill={GREENS[k]}>
          <circle cx={x} cy={y + 26} r={r} />
          <path d={`M${x - 6} ${y - 3}L${x} ${y - 21} ${x + 6} ${y - 3}Z`} />
          <rect x={x - 1.3} y={y - 4} width="2.6" height="7" />
        </g>
      ))}
      <path d="M0 122Q50 112 105 124V140H0Z" fill="#165a36" />
    </>
  );
}

const SANDS = ['#f39c1f', '#e0820f', '#c96b08', '#ac5605'];

function Dunes({ v }: { v: number }) {
  return (
    <>
      <circle cx="50" cy="62" r="43" fill="#fff3b8" opacity=".75" />
      {SANDS.slice(0, v - 4).map((sand, k) => {
        const y = 98 - (v - 5) * 3 + k * 9;
        const d =
          k % 2
            ? `M0 ${y + 8}Q30 ${y + 10} 62 ${y - 6}Q82 ${y + 8} 105 ${y + 6}`
            : `M0 ${y + 4}Q18 ${y + 2} 36 ${y - 8}Q58 ${y + 8} 105 ${y + 6}`;
        return <path key={sand} d={`${d}V140H0Z`} fill={sand} />;
      })}
      <path d="M0 124Q50 114 105 126V140H0Z" fill="#a04f04" />
    </>
  );
}

function Volcano({ v }: { v: number }) {
  const top = 112 - (v - 8) * 6;
  return (
    <>
      <g fill="#ffb52e">
        {[
          [17, 2],
          [84, -4],
          [24, -14],
          [77, -18],
        ]
          .slice(0, v - 8)
          .map(([x, y]) => (
            <circle key={x} cx={x} cy={top - 10 + y!} r="3.4" />
          ))}
      </g>
      <path d={`M-6 142L36 ${top}H64L106 142Z`} fill="#4b0a18" />
      <path
        d={`M36 ${top}H64L69 ${top + 9}Q65 ${top + 19} 61 ${top + 10}T54 ${top + 14}Q50 ${top + 30} 46 ${top + 13}T39 ${top + 12}Q35 ${top + 17} 31 ${top + 8.5}Z`}
        fill="#ff8a1f"
      />
    </>
  );
}

function Scene({ v }: { v: number }) {
  if (v < 0) return <Night v={v} />;
  if (v === 0) return <Lake />;
  if (v < 5) return <Valley v={v} />;
  return v < 9 ? <Dunes v={v} /> : <Volcano v={v} />;
}

/** `v` is null for a face-down card. Small cards show only a large number. */
export function Face({ v }: { v: number | null }) {
  if (v === null) return <Back />;
  const field = v < 0 ? '#2948c4' : FIELD[v]!;
  const ink = v < 0 || v > 8 ? '#fff' : INK;
  const wide = v < 0 || v > 9;
  const corner = (
    <>
      <Figure v={v} x={wide ? 20 : 16} y={26} size={20} width={22} />
      <Underline v={v} x={16} y={29} width={11} />
    </>
  );
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <rect width="100" height="140" rx="9" fill={PAPER} />
      <svg x="5" y="5" width="90" height="130" viewBox="5 5 90 130" aria-hidden="true">
        <rect x="5" y="5" width="90" height="130" rx="6" fill={field} />
        <g className="full">
          <Scene v={v} />
        </g>
      </svg>
      <g className="full">
        <g fill={ink}>
          {corner}
          <Figure v={v} x={50} y={84} size={62} width={66} />
          <Underline v={v} x={50} y={90} width={32} />
        </g>
        <g fill="#fff" transform="rotate(180 50 70)">
          {corner}
        </g>
      </g>
      <g className="big" fill={ink}>
        <Figure v={v} x={50} y={98} size={84} width={82} />
        <Underline v={v} x={50} y={107} width={44} />
      </g>
    </svg>
  );
}
