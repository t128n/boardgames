import { useEffect, useRef } from 'react';
import { dropped } from './stage.tsx';

interface Drag {
  node: HTMLElement;
  key: string;
  copy: HTMLElement | null;
  x: number;
  y: number;
  pointer: number;
}

/**
 * Lets players drag anything marked `data-drag="<name>"` onto anything marked `data-drop="<name>"`.
 * Tapping keeps working: a drag only starts after a few pixels.
 */
export function useDrag(on: { start?(name: string): void; drop(name: string, target: string): boolean }) {
  const handlers = useRef(on);
  handlers.current = on;

  useEffect(() => {
    let drag: Drag | null = null;
    let swallowClick = false;
    const targetAt = (e: PointerEvent) =>
      document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drop]') ?? null;
    const unmark = () => {
      for (const n of document.querySelectorAll('.drop-here')) n.classList.remove('drop-here');
    };
    const down = (e: PointerEvent) => {
      const node = (e.target as Element).closest<HTMLElement>('[data-drag]');
      if (!node || e.button || drag) return;
      drag = { node, key: node.dataset.drag!, copy: null, x: e.clientX, y: e.clientY, pointer: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      const [x, y] = [e.clientX - drag.x, e.clientY - drag.y];
      if (!drag.copy) {
        if (Math.hypot(x, y) < 8) return;
        const box = drag.node.getBoundingClientRect();
        const copy = drag.node.cloneNode(true) as HTMLElement;
        for (const name of ['data-k', 'data-drag', 'data-drop', 'id']) copy.removeAttribute(name);
        copy.classList.add('loose', 'dragged');
        Object.assign(copy.style, {
          left: `${box.left}px`,
          top: `${box.top}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
        });
        document.body.append(copy);
        drag.copy = copy;
        drag.node.classList.add('lifted');
        handlers.current.start?.(drag.key);
      }
      drag.copy.style.transform = `translate(${x}px, ${y}px) scale(1.06) rotate(-2deg)`;
      unmark();
      targetAt(e)?.classList.add('drop-here');
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      const { copy, key, node } = drag;
      drag = null;
      unmark();
      node.classList.remove('lifted');
      if (!copy) return;
      const box = copy.getBoundingClientRect();
      copy.remove();
      swallowClick = true;
      setTimeout(() => {
        swallowClick = false;
      });
      const target = e.type === 'pointerup' ? targetAt(e)?.dataset.drop : undefined;
      if (target === undefined) return;
      const place = node.dataset.k;
      if (place) dropped.set(place, box);
      if (!handlers.current.drop(key, target)) dropped.clear();
    };
    const click = (e: MouseEvent) => {
      if (!swallowClick) return;
      e.stopPropagation();
      e.preventDefault();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      document.removeEventListener('click', click, true);
      drag?.copy?.remove();
    };
  }, []);
}
