import { expect, test } from 'bun:test';
import { rules as clearStack } from '@boardgames/clear-stack/rules';
import { type Rules, same, seeded } from '@boardgames/engine';
import {
  type HostEvents,
  type JoinEvents,
  type Link,
  type Network,
  Session,
} from '@boardgames/engine/session';
import { rules as longRows } from '@boardgames/long-rows/rules';
import { rules as lowDozen } from '@boardgames/low-dozen/rules';
import { rules as trueTricks } from '@boardgames/true-tricks/rules';

/** A clock that only moves when told to. */
class Clock {
  now = 0;
  private timers: { at: number; run: () => void }[] = [];
  after = (ms: number, run: () => void) => {
    const timer = { at: this.now + ms, run };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((t) => t !== timer);
    };
  };
  tick(ms: number) {
    this.now += ms;
    const due = this.timers.filter((t) => t.at <= this.now).sort((a, b) => a.at - b.at);
    this.timers = this.timers.filter((t) => t.at > this.now);
    for (const t of due) t.run();
  }
}

/** Connections between sessions in one process, with delay, that can be cut. */
class Wires implements Network {
  private hosts = new Map<string, HostEvents>();
  private cuts: (() => void)[] = [];
  dropped = 0;
  constructor(
    private clock: Clock,
    private random: () => number,
  ) {}

  host(room: string, on: HostEvents) {
    this.hosts.set(room, on);
    this.clock.after(5, () => on.status(true, null));
    return { close: () => void this.hosts.delete(room) };
  }

  join(room: string, on: JoinEvents) {
    let open = true;
    const dial = () => {
      const host = this.hosts.get(room);
      if (!open) return;
      if (!host) {
        this.clock.after(200, dial);
        return;
      }
      const [near, far, cut] = this.pair();
      this.cuts.push(() => {
        cut();
        on.lost();
        this.clock.after(300, dial);
      });
      host.arrive(far);
      on.connected(near);
    };
    this.clock.after(20, dial);
    return {
      close: () => {
        open = false;
      },
    };
  }

  cutOne() {
    const cut = this.cuts.splice(Math.floor(this.random() * this.cuts.length), 1)[0];
    if (cut) this.dropped++;
    cut?.();
  }

  private pair(): [Link, Link, () => void] {
    type On = Parameters<Link['listen']>[0];
    const ends: (On | null)[] = [null, null];
    const latest = [0, 0];
    let alive = true;
    const link = (me: 0 | 1): Link => ({
      send: (message) => {
        if (!alive) return;
        const text = JSON.stringify(message);
        const other = 1 - me;
        latest[me] = Math.max(latest[me]!, this.clock.now + 10 + this.random() * 250);
        this.clock.after(latest[me]! - this.clock.now, () => alive && ends[other]?.message(JSON.parse(text)));
      },
      close: () => {
        alive = false;
      },
      listen: (on) => {
        ends[me] = on;
      },
    });
    const cut = () => {
      if (!alive) return;
      alive = false;
      for (const end of ends) end?.closed();
    };
    return [link(0), link(1), cut];
  }
}

const all = [lowDozen, longRows, trueTricks, clearStack] as unknown as Rules<unknown, unknown>[];

function phone(rules: Rules<unknown, unknown>, clock: Clock, wires: Network, random: () => number) {
  const saved = new Map<string, string>();
  const make = () =>
    new Session(rules, {
      network: async () => wires,
      random,
      after: clock.after,
      pace: () => 100,
      store: {
        read: (key) => JSON.parse(saved.get(key) ?? 'null'),
        write: (key, value) => void saved.set(key, JSON.stringify(value)),
      },
    });
  return { session: make(), reload: make };
}

for (const rules of all) {
  test(`${rules.id}: three phones finish games over a bad connection`, async () => {
    let dropped = 0;
    for (let game = 0; game < 25; game++) {
      const random = seeded(game + 40);
      const clock = new Clock();
      const wires = new Wires(clock, random);
      const host = phone(rules, clock, wires, random).session;
      const guests = [0, 1].map(() => phone(rules, clock, wires, random).session);
      const settle = async (ms: number) => {
        for (let t = 0; t < ms; t += 10) {
          clock.tick(10);
          if (t % 200 === 0) await Promise.resolve();
        }
      };
      host.invite();
      await Promise.resolve();
      await settle(50);
      for (const [i, guest] of guests.entries()) guest.join(host.get().code, `Guest ${i + 1}`);
      await Promise.resolve();
      await settle(2000);
      expect(host.get().people.map((p) => p.kind)).toEqual(['here', 'guest', 'guest']);
      host.addBot();
      host.start();

      const phones = [host, ...guests];
      for (let t = 0; !host.get().winners; t++) {
        if (t > 400_000) throw new Error('the game got stuck');
        clock.tick(20);
        if (random() < 0.004) wires.cutOne();
        for (const s of phones) {
          const { step, moves } = s.get();
          if (random() < 0.2) s.played(step);
          if (moves.length && random() < 0.2) s.act(moves[Math.floor(random() * moves.length)]);
        }
      }
      for (let t = 0; t < 1000; t++) {
        clock.tick(20);
        for (const s of phones) s.played(s.get().step);
      }
      for (const guest of guests) {
        const { state, me, linked } = guest.get();
        expect(linked).toBe(true);
        const truth = (host as unknown as { host: { see(seat: number): unknown } }).host.see(me);
        expect(same(state, truth)).toBe(true);
      }
      dropped += wires.dropped;
    }
    expect(dropped).toBeGreaterThan(20);
  }, 300_000);
}

test('a host who reloads the page gets the game and the guests back', async () => {
  const random = seeded(5);
  const clock = new Clock();
  const wires = new Wires(clock, random);
  const hostPhone = phone(all[2]!, clock, wires, random);
  const guest = phone(all[2]!, clock, wires, random).session;
  const wait = async (ms: number) => {
    for (let t = 0; t < ms; t += 50) {
      clock.tick(50);
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  hostPhone.session.invite();
  await wait(100);
  guest.join(hostPhone.session.get().code, 'Ada');
  await wait(1000);
  hostPhone.session.addBot();
  hostPhone.session.start();
  await wait(8000);
  const before = guest.get();
  expect(before.screen).toBe('game');

  const again = hostPhone.reload();
  expect(again.get().screen).toBe('game');
  expect(again.get().people[1]?.away).toBe(true);
  wires.cutOne();
  await wait(3000);
  expect(again.get().people[1]?.away).toBe(false);
  expect(guest.get().linked).toBe(true);
});

test('a guest on another version is turned away', async () => {
  const random = seeded(6);
  const clock = new Clock();
  const wires = new Wires(clock, random);
  const rules = all[0]!;
  const host = phone(rules, clock, wires, random).session;
  const guest = phone({ ...rules, version: rules.version + 1 }, clock, wires, random).session;
  host.invite();
  await Promise.resolve();
  guest.join(host.get().code, 'Old');
  await Promise.resolve();
  for (let t = 0; t < 40; t++) clock.tick(50);
  expect(guest.get().refusal).toBe('version');
  expect(host.get().people).toHaveLength(1);
});

test('joining another game leaves the game on this phone alone', async () => {
  const random = seeded(7);
  const clock = new Clock();
  const { session } = phone(all[1]!, clock, new Wires(clock, random), random);
  session.start();
  const { state } = session.get();
  session.openJoin('');
  expect(session.get().screen).toBe('join');
  session.leave();
  expect(session.get().screen).toBe('game');
  expect(same(session.get().state, state)).toBe(true);
});
