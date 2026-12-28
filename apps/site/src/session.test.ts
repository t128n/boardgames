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
    let closing = false;
    const link = (me: 0 | 1): Link => ({
      send: (message) => {
        if (!alive || closing) return;
        const text = JSON.stringify(message);
        const other = 1 - me;
        latest[me] = Math.max(latest[me]!, this.clock.now + 10 + this.random() * 250);
        this.clock.after(latest[me]! - this.clock.now, () => alive && ends[other]?.message(JSON.parse(text)));
      },
      // What was sent before closing still arrives.
      close: () => {
        closing = true;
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

/** Two phones and nothing in the way: messages take 10 ms, and `settle` lets everything finish. */
async function pair(rules: Rules<unknown, unknown>, seed: number) {
  const random = seeded(seed);
  const clock = new Clock();
  const wires = new Wires(clock, () => 0);
  const host = phone(rules, clock, wires, random).session;
  const guestPhone = phone(rules, clock, wires, random);
  const guest = guestPhone.session;
  const settle = async (ms = 1000, sessions = [host, guest]) => {
    for (let t = 0; t < ms; t += 10) {
      clock.tick(10);
      for (const s of sessions) s.played(s.get().step);
      await Promise.resolve();
    }
  };
  host.invite();
  await settle(100);
  guest.join(host.get().code, 'Ada');
  await settle(200);
  while (host.get().people.length < rules.min) host.addBot();
  return { host, guest, guestPhone, clock, wires, settle };
}

test('a tap meant for an earlier turn does not count', async () => {
  const rules = all[1]!;
  const clock = new Clock();
  const random = seeded(11);
  let host: HostEvents | null = null;
  const network: Network = {
    host(_, on) {
      host = on;
      return { close() {} };
    },
    join: () => ({ close() {} }),
  };
  const { session } = phone(rules, clock, network, random);
  session.invite();
  await Promise.resolve();

  type News = { t: string; ack: number; turn: number; by: number | null };
  const heard: News[] = [];
  let say = (_: unknown) => {};
  host!.arrive({
    send: (message) => void heard.push(message as News),
    close() {},
    listen: (on) => {
      say = on.message;
    },
  });
  say({ t: 'hello', version: `1.${rules.version}`, token: 'token', name: 'Ada' });
  session.start();
  const finish = () => {
    for (let i = 0; i < 20; i++) session.played(session.get().step);
  };
  const guestTurn = () => session.get().turn.includes(1);
  while (!guestTurn() || (session.get().state as { phase: string }).phase !== 'white') {
    finish();
    const { moves } = session.get();
    if (moves.length) session.act(moves[0]);
    else say({ t: 'move', n: heard.at(-1)!.ack + 1, turn: heard.at(-1)!.turn, move: { t: 'roll' } });
  }
  finish();

  const news = heard.findLast((m) => m.t === 'state')!;
  const before = session.get().state;
  say({ t: 'move', n: news.ack + 1, turn: news.turn - 1, move: { t: 'skip' } });
  finish();
  expect(same(session.get().state, before)).toBe(true);
  const answer = heard.at(-1)!;
  expect(answer).toMatchObject({ ack: news.ack + 1, by: null });

  // The same tap, made in this turn, does.
  say({ t: 'move', n: answer.ack + 1, turn: answer.turn, move: { t: 'skip' } });
  finish();
  expect(same(session.get().state, before)).toBe(false);
  expect(heard.at(-1)).toMatchObject({ by: 1 });

  // The next time it is their turn, the old number is no longer good.
  while (!guestTurn()) {
    session.act(session.get().moves[0]);
    finish();
  }
  expect(heard.at(-1)!.turn).toBeGreaterThan(answer.turn);
});

test('opening the invite twice on one phone keeps the newest page and tells the other', async () => {
  const { host, guest, guestPhone, settle } = await pair(all[0]!, 12);
  const second = guestPhone.reload();
  second.join(host.get().code, 'Ada');
  await settle(3000, [host, guest, second]);
  expect(guest.get().refusal).toBe('elsewhere');
  expect(second.get().joined).toBe(true);
  expect(host.get().people).toHaveLength(2);
});

test('a refused player sees why, and gets their own game back', async () => {
  const { host, clock, wires, settle } = await pair(all[1]!, 13);
  host.start();
  const { session: late } = phone(all[1]!, clock, wires, seeded(1));
  late.start();
  const { state } = late.get();
  late.join(host.get().code, 'Late');
  await settle(500);
  expect(late.get()).toMatchObject({ screen: 'game', role: 'solo', refusal: 'started' });
  expect(same(late.get().state, state)).toBe(true);
});

test('computers alone play on after a round', async () => {
  const random = seeded(14);
  const clock = new Clock();
  const { session } = phone(all[0]!, clock, new Wires(clock, random), random);
  session.setSeats(session.get().seats.map((s) => ({ ...s, bot: true })));
  session.start();
  for (let t = 0; t < 200_000 && !session.get().winners; t++) {
    clock.tick(50);
    session.played(session.get().step);
  }
  expect(session.get().winners).not.toBeNull();
});
