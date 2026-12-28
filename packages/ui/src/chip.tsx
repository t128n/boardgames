import type { Seat } from '@boardgames/engine';

/** A player's colour with their initial. */
export function Chip({ seat, name }: { seat: Seat; name: string }) {
  const initial = /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase();
  return (
    <span className="chip" data-seat={seat % 8} aria-hidden="true">
      {initial ?? seat + 1}
    </span>
  );
}
