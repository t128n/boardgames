import { Component, createRef, type ReactNode } from 'react';
import { settings } from './settings.ts';
import { type Sound, sounds } from './sound.ts';

/*
 * Plays the change from one game step to the next.
 *
 * Tables mark what can move with `data-k`, a name for a place that is unique on the table, and what can be
 * turned over with `data-face`, which changes when the card shows something else. The stage then animates:
 *   1. every flight the game asks for,
 *   2. marked things that ended up somewhere else, such as cards closing a gap in a hand,
 *   3. cards that show another face than before.
 *
 * It also makes the table fit the space the page has for it, so nobody has to scroll during a game.
 */

export interface Flight {
  from: string;
  to: string;
  /**
   * 'in' shows the card that is at `to` now. 'out' shows the card that was at `from` before and lets it
   * disappear on arrival.
   */
  show: 'in' | 'out';
  /** The card leaves as it lay at `from`, such as face down on a deck, and turns over on the way. */
  turns?: boolean;
  delay?: number;
}

export interface Motion {
  flights?: Flight[];
  /** Plays when the step starts. */
  sound?: Sound;
  /** A short text over a place, such as points won. */
  label?: { at: string; text: string };
  /** How long to look at the result before the next step, in milliseconds. */
  hold?: number;
}

/** What was at a place before the step. */
interface Place {
  box: DOMRect;
  face: string | undefined;
  small: boolean;
  copy: HTMLElement;
}

interface Before {
  motion: Motion;
  places: Map<string, Place>;
}

interface Props<State> {
  state: State;
  step: number;
  scene: number;
  motion(from: State, to: State): Motion;
  onPlayed(step: number): void;
  children: ReactNode;
}

const FLY = 440;
const TURN = 170;
const CURVE = 'cubic-bezier(.45,.05,.25,1)';
const VIEW = 'perspective(600px)';

/** Where a dragged card was let go. Its flight starts there instead of at its place. */
export const dropped = new Map<string, DOMRect>();

/** Only reached next to a long score table on a small phone. */
const SMALLEST = 0.1;

const middle = (box: DOMRect) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Stage<State> extends Component<Props<State>> {
  private readonly space = createRef<HTMLDivElement>();
  private readonly root = createRef<HTMLDivElement>();
  private readonly resized = new ResizeObserver(() => {
    const { size } = this;
    this.fit(false);
    // Turning the phone moves every place, so cards on their way go straight to theirs.
    if (size.width !== this.size.width || size.height !== this.size.height) this.clear();
  });
  private size = { width: 0, height: 0 };
  private scale = 1;
  private readonly extras = new Set<HTMLElement>();
  private mounted = false;

  componentDidMount() {
    this.mounted = true;
    this.fit(true);
    this.resized.observe(this.space.current!);
    this.finish(0);
  }

  componentWillUnmount() {
    this.mounted = false;
    this.resized.disconnect();
    this.clear();
  }

  getSnapshotBeforeUpdate(previous: Props<State>): Before | null {
    if (previous.step === this.props.step || previous.scene !== this.props.scene || still()) return null;
    const places: Before['places'] = new Map();
    for (const node of this.marked()) {
      const key = node.dataset.k!;
      places.set(key, {
        box: dropped.get(key) ?? node.getBoundingClientRect(),
        face: node.dataset.face,
        small: !!node.closest('.small'),
        copy: node.cloneNode(true) as HTMLElement,
      });
    }
    return { motion: this.props.motion(previous.state, this.props.state), places };
  }

  componentDidUpdate(previous: Props<State>, _: unknown, before: Before | null) {
    this.fit(previous.scene !== this.props.scene);
    if (previous.step === this.props.step) return;
    dropped.clear();
    this.clear();
    if (!before) {
      this.finish(0);
      return;
    }
    // The other parts of the page change in the same moment, and the table may get another size from that.
    const { scale, size } = this;
    const { step } = this.props;
    queueMicrotask(() => {
      if (!this.mounted || this.props.step !== step) return;
      this.fit(false);
      if (this.scale !== scale || this.size.height !== size.height) this.measureAgain(before);
      void this.play(before);
    });
  }

  /** The table changed size, so cards leave from where their places are now. */
  private measureAgain({ places }: Before) {
    const now = new Map(Array.from(this.marked(), (node) => [node.dataset.k!, node]));
    for (const [key, place] of places) {
      const node = now.get(key);
      if (node) place.box = node.getBoundingClientRect();
    }
  }

  render() {
    return (
      <div className="space" ref={this.space}>
        <div className="stage" ref={this.root}>
          {this.props.children}
        </div>
      </div>
    );
  }

  /** Shrinks the table until it fits. It only grows again in a new scene or space, so cards keep their size. */
  private fit(again: boolean) {
    const { clientWidth: width, clientHeight: height } = this.space.current!;
    const stage = this.root.current!;
    if (!width || !height) return;
    const fresh = again || width !== this.size.width || height !== this.size.height;
    this.size = { width, height };
    const fits = (scale: number) => {
      stage.style.width = `${width / scale}px`;
      return stage.scrollHeight * scale <= height + 0.5 && stage.scrollWidth * scale <= width + 0.5;
    };
    stage.style.minHeight = '0';
    if (fresh) this.scale = 1;
    if (!fits(this.scale)) {
      let [low, high] = [SMALLEST, this.scale];
      while (high - low > 0.005) {
        const half = (low + high) / 2;
        if (fits(half)) low = half;
        else high = half;
      }
      this.scale = low;
      stage.style.width = `${width / low}px`;
    }
    stage.style.minHeight = `${height / this.scale}px`;
    stage.style.transform = this.scale < 1 ? `scale(${this.scale})` : '';
  }

  private marked(): NodeListOf<HTMLElement> {
    return this.root.current!.querySelectorAll('[data-k]');
  }

  private async play({ motion, places }: Before) {
    const { step } = this.props;
    const now = new Map(Array.from(this.marked(), (node) => [node.dataset.k!, node]));
    const flights = motion.flights ?? [];
    const flown = new Set(flights.flatMap((f) => (f.show === 'in' ? [f.to] : [])));
    const jobs: Promise<unknown>[] = [];
    // What lies on a pile until the card that covers it has landed.
    const covered = new Map<string, HTMLElement[]>();
    for (const { from, to, show } of flights) {
      const old = places.get(to);
      if (show !== 'in' || !now.has(to) || covered.has(to)) continue;
      covered.set(to, []);
      const leaves = flights.some((f) => f.from === to) || from === to;
      if (!old || leaves) continue;
      const card = old.copy.cloneNode(true) as HTMLElement;
      card.classList.toggle('small', old.small);
      this.overlay(card, old.box);
      covered.get(to)!.push(card);
    }

    if (motion.sound) sounds[motion.sound]();
    for (const flight of flights) {
      const from = places.get(flight.from);
      const target = now.get(flight.to);
      if (!from || !target) continue;
      jobs.push(this.fly(flight, from, target, covered.get(flight.to)));
    }
    const turning: { node: HTMLElement; old: HTMLElement }[] = [];
    for (const [key, node] of now) {
      const old = places.get(key);
      if (!old || flown.has(key)) continue;
      if (old.face !== node.dataset.face && old.face !== undefined && node.dataset.face !== undefined) {
        turning.push({ node, old: old.copy });
      } else {
        jobs.push(this.slide(node, old.box));
      }
    }
    const gap = Math.min(70, 1400 / turning.length);
    turning.forEach(({ node, old }, i) => {
      jobs.push(this.turnOver(node, old, i * gap));
    });
    const labelled = motion.label && now.get(motion.label.at);
    if (motion.label && labelled) this.label(labelled, motion.label.text);

    await Promise.all(jobs);
    if (this.mounted && this.props.step === step) this.finish(motion.hold ?? 0);
  }

  private finish(hold: number) {
    const { step, onPlayed } = this.props;
    const done = () => {
      if (this.mounted && this.props.step === step) onPlayed(step);
    };
    if (hold && !still()) setTimeout(done, this.pace(hold));
    else queueMicrotask(done);
  }

  private pace(ms: number) {
    return settings.get().fast ? ms / 2 : ms;
  }

  private animate(node: HTMLElement, frames: Keyframe[], ms: number, delay = 0, easing = CURVE) {
    // A loose card holds its last position until it is removed. A card on the table ends in its own place.
    const fill: FillMode = this.extras.has(node) ? 'both' : 'backwards';
    const timing = { duration: this.pace(ms), delay: this.pace(delay), easing, fill };
    return node.animate(frames, timing).finished.catch(() => {});
  }

  /** Puts a loose card over the page. */
  private overlay(node: HTMLElement, box: DOMRect) {
    node.removeAttribute('data-k');
    node.setAttribute('aria-hidden', 'true');
    node.classList.add('loose');
    Object.assign(node.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      visibility: 'visible',
    });
    document.body.append(node);
    this.extras.add(node);
  }

  private remove(node: HTMLElement) {
    node.remove();
    this.extras.delete(node);
  }

  private clear() {
    for (const node of this.extras) node.remove();
    this.extras.clear();
    for (const node of this.root.current ? this.marked() : []) node.style.removeProperty('visibility');
  }

  private async fly(
    { show, turns, delay = 0 }: Flight,
    from: Place,
    target: HTMLElement,
    covered: HTMLElement[] | undefined,
  ) {
    const to = target.getBoundingClientRect();
    if (!to.width || !from.box.width) return;
    const arrives = show === 'in';
    const small = !!target.closest('.small');
    const copy = (node: HTMLElement) => {
      const card = node.cloneNode(true) as HTMLElement;
      this.overlay(card, to);
      // A card changes between its large and its small face in the middle, where nobody sees it.
      card.classList.toggle('small', from.small);
      if (small !== from.small) {
        setTimeout(() => card.classList.toggle('small', small), this.pace(delay + FLY / 2));
      }
      return card;
    };

    const [a, b] = [middle(from.box), middle(to)];
    const [x, y] = [a.x - b.x, a.y - b.y];
    const start = from.box.width / to.width;
    const top = Math.max(1, start) * 1.08;
    const lift = Math.min(46, 14 + Math.hypot(x, y) * 0.07);
    /** `wide` squeezes the card at the start, in the middle and at the end, which looks like turning it over. */
    const path = (wide: [number, number, number]) => [
      { transform: `translate(${x}px, ${y}px) scale(${start * wide[0]}, ${start})` },
      { transform: `translate(${x / 2}px, ${y / 2 - lift}px) scale(${top * wide[1]}, ${top})` },
      { transform: `translate(0px, 0px) scale(${wide[2]}, 1)` },
    ];

    const card = copy(arrives ? target : from.copy);
    const cards = [card];
    if (arrives) target.style.visibility = 'hidden';
    setTimeout(sounds.slide, this.pace(delay));
    if (turns) {
      const back = copy(from.copy);
      cards.push(back);
      await Promise.all([
        this.animate(card, path([0, 0, 1]), FLY, delay),
        this.animate(back, path([1, 0, 0]), FLY, delay),
      ]);
    } else {
      await this.animate(card, path([1, 1, 1]), FLY, delay);
    }
    if (!arrives && covered) {
      covered.push(card);
    } else {
      for (const node of [...cards, ...(covered ?? [])]) this.remove(node);
    }
    if (arrives) target.style.removeProperty('visibility');
    if (this.mounted) sounds.land();
  }

  private async slide(node: HTMLElement, from: DOMRect) {
    const to = node.getBoundingClientRect();
    // The card moves inside the scaled table.
    const [x, y] = [(from.left - to.left) / this.scale, (from.top - to.top) / this.scale];
    if (!from.width || Math.hypot(x, y) < 3) return;
    await this.animate(node, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], 260);
  }

  private async turnOver(node: HTMLElement, old: HTMLElement, delay: number) {
    this.overlay(old, node.getBoundingClientRect());
    old.classList.toggle('small', !!node.closest('.small'));
    node.style.visibility = 'hidden';
    const raised = 'translateY(-10px) scale(1.08)';
    await this.animate(
      old,
      [{ transform: `${VIEW} rotateY(0)` }, { transform: `${VIEW} ${raised} rotateY(90deg)` }],
      TURN,
      delay,
      'ease-in',
    );
    this.remove(old);
    node.style.removeProperty('visibility');
    if (this.mounted) sounds.turn();
    await this.animate(
      node,
      [{ transform: `${VIEW} ${raised} rotateY(-90deg)` }, { transform: `${VIEW} rotateY(0)` }],
      TURN * 1.2,
      0,
      'ease-out',
    );
  }

  private label(target: HTMLElement, text: string) {
    const box = target.getBoundingClientRect();
    const node = document.createElement('div');
    node.className = 'points';
    node.textContent = text;
    Object.assign(node.style, { left: `${middle(box).x}px`, top: `${middle(box).y}px` });
    document.body.append(node);
    this.extras.add(node);
    const at = (y: number, opacity: number, offset: number) => ({
      transform: `translate(-50%, calc(-50% + ${y}px))`,
      opacity,
      offset,
    });
    void this.animate(node, [at(10, 0, 0), at(0, 1, 0.2), at(-14, 1, 0.75), at(-30, 0, 1)], 1200).then(() =>
      this.remove(node),
    );
  }
}
