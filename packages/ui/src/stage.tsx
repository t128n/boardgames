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

interface Before {
  motion: Motion;
  places: Map<string, { box: DOMRect; face: string | undefined; small: boolean; copy: HTMLElement }>;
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

/** Tables with many players on a small phone stop shrinking here. */
const SMALLEST = 0.3;

const middle = (box: DOMRect) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Stage<State> extends Component<Props<State>> {
  private readonly space = createRef<HTMLDivElement>();
  private readonly root = createRef<HTMLDivElement>();
  private readonly resized = new ResizeObserver(() => this.fit(true));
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
    if (before) void this.play(before);
    else this.finish(0);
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

  /** Shrinks the table until it fits. It only grows again when `again` is set, so cards keep their size. */
  private fit(again: boolean) {
    const { clientWidth: width, clientHeight: height } = this.space.current!;
    const stage = this.root.current!;
    if (!width || !height) return;
    const fits = (scale: number) => {
      stage.style.width = `${width / scale}px`;
      return stage.scrollHeight * scale <= height + 0.5 && stage.scrollWidth * scale <= width + 0.5;
    };
    stage.style.minHeight = '0';
    if (again) this.scale = 1;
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

    if (motion.sound) sounds[motion.sound]();
    for (const flight of flights) {
      const from = places.get(flight.from);
      const target = now.get(flight.to);
      if (!from || !target) continue;
      const arrives = flight.show === 'in';
      const card = arrives ? (target.cloneNode(true) as HTMLElement) : from.copy;
      if (!arrives) card.classList.toggle('small', from.small);
      jobs.push(this.fly(card, from.box, target, arrives, flight.delay ?? 0));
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
    const timing = { duration: this.pace(ms), delay: this.pace(delay), easing, fill: 'backwards' as const };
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

  private async fly(card: HTMLElement, from: DOMRect, target: HTMLElement, arrives: boolean, delay: number) {
    const to = target.getBoundingClientRect();
    if (!to.width || !from.width) return;
    this.overlay(card, to);
    if (arrives) {
      card.classList.toggle('small', !!target.closest('.small'));
      target.style.visibility = 'hidden';
    }
    const [a, b] = [middle(from), middle(to)];
    const [x, y] = [a.x - b.x, a.y - b.y];
    const scale = from.width / to.width;
    const lift = Math.min(46, 14 + Math.hypot(x, y) * 0.07);
    setTimeout(sounds.slide, this.pace(delay));
    await this.animate(
      card,
      [
        { transform: `translate(${x}px, ${y}px) scale(${scale})` },
        { transform: `translate(${x / 2}px, ${y / 2 - lift}px) scale(${Math.max(1, scale) * 1.08})` },
        { transform: 'none' },
      ],
      FLY,
      delay,
    );
    this.remove(card);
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
