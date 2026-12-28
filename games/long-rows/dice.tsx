import type { CSSProperties } from 'react';

/** Which of the nine positions show a dot, by value. */
const DOTS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

interface Props {
  value: number;
  /** The row the die belongs to, or null for a white die. */
  row: number | null;
  /** Tumbles in. Give the die a new key for every roll. */
  rolled?: boolean;
  order?: number;
  idle?: boolean;
  label?: string;
}

export function Die({ value, row, rolled, order = 0, idle, label }: Props) {
  const style = { '--order': order } as CSSProperties;
  return (
    <span
      className={`die${row === null ? ' white' : ''}${rolled ? ' rolled' : ''}${idle ? ' idle' : ''}`}
      data-row={row}
      style={style}
      role="img"
      aria-label={label ? `${label} die: ${value}` : `Die: ${value}`}
    >
      <svg viewBox="0 0 48 48" aria-hidden="true">
        {DOTS[value]!.map((k) => (
          <circle key={k} cx={12 + (k % 3) * 12} cy={12 + Math.floor(k / 3) * 12} r="4.6" />
        ))}
      </svg>
    </span>
  );
}
