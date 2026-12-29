import { GuestGame, type Update } from './guest.ts';
import { HostGame, type Member, member, publicly } from './host.ts';
import {
  cleanName,
  isObject,
  type Link,
  type Network,
  type Person,
  type Problem,
  readToHost,
  type ToGuest,
  type ToHost,
} from './protocol.ts';
import {
  initialOptions,
  type Options,
  type Random,
  type Rules,
  type ScoreTable,
  type Seat,
} from './rules.ts';

export type * from './protocol.ts';

/** Raise this when the messages between phones change. */
const PROTOCOL = 1;
const NAMES = ['Mara', 'Otis', 'Juno', 'Pim', 'Edda', 'Levi', 'Noor', 'Tove'];
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
/** A step moves on by itself after this long, in case no table is on screen to finish it. */
const STEP_LIMIT = 6000;
const LONGEST_QUEUE = 12;

export interface Device {
  /** Loaded only when someone plays across phones. */
  network(): Promise<Network>;
  random: Random;
  after(ms: number, run: () => void): () => void;
  store: { read(key: 'game' | 'guest'): unknown; write(key: 'game' | 'guest', value: unknown): void };
  /** How long a computer player seems to think. */
  pace(): number;
}

export interface SetupSeat {
  name: string;
  bot: boolean;
}

type Rejection = Extract<ToGuest<never>, { t: 'no' }>['why'];
export type Refusal = Rejection | 'ended';

/** Everything the screen needs. A new object for every change, never edited. */
export interface Snapshot<State, Move> {
  screen: 'setup' | 'lobby' | 'join' | 'game';
  role: 'solo' | 'host' | 'guest';
  seats: SetupSeat[];
  options: Options;
  code: string;
  /** The connection works. Always true when playing on one phone. */
  linked: boolean;
  joined: boolean;
  problem: Problem | null;
  /** Why the last game across phones ended. */
  refusal: Refusal | null;
  people: Person[];
  /** The seat this screen belongs to. */
  me: Seat;
  /** The game as `me` may see it right now. */
  state: State | null;
  /** Changes with every step. Odd jumps in the game change `scene` too, and are not animated. */
  step: number;
  scene: number;
  /** Legal moves for `me`. Empty while a step is playing or the host has to answer. */
  moves: Move[];
  /** No step is playing, so the table shows the newest state at rest. */
  settled: boolean;
  turn: Seat[];
  /** The phone has to be passed to `me` before the cards may be shown. */
  covered: boolean;
  winners: Seat[] | null;
  score: ScoreTable | null;
  /** Players on turn whose phone lost the connection. Only the host can fill in for them. */
  missing: Seat[];
}

interface Saved<State> {
  version: number;
  seats: SetupSeat[];
  options: Options;
  code: string;
  lobby: Member[] | null;
  game: { members: Member[]; options: Options; state: State } | null;
}

export function cleanCode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
}

export class Session<State, Move> {
  readonly rules: Rules<State, Move>;
  private readonly device: Device;
  private readonly listeners = new Set<() => void>();
  private snapshot: Snapshot<State, Move>;

  private seats: SetupSeat[];
  private options: Options;
  private refusal: Refusal | null = null;

  // Playing across phones
  private role: 'solo' | 'host' | 'guest' = 'solo';
  private joining = false;
  private code = '';
  private linked = true;
  private joined = false;
  private problem: Problem | null = null;
  private network: { close(): void } | null = null;
  private people: Person[] = [];

  // Host, or one phone
  private lobby: Member[] | null = null;
  private host: HostGame<State, Move> | null = null;
  private readonly links = new Map<string, Link>();
  private stopBot = () => {};
  /** The local player who last asked to see the cards. */
  private uncovered: Seat | null = null;

  // Guest
  private guest: GuestGame<State, Move> | null = null;
  private toHost: Link | null = null;
  private me: Seat = 0;
  private token = '';
  private name = '';

  // What is on screen
  private shown: State | null = null;
  private queue: State[] = [];
  private playing = false;
  private step = 0;
  private scene = 0;
  private stopLimit = () => {};

  constructor(rules: Rules<State, Move>, device: Device) {
    this.rules = rules;
    this.device = device;
    this.options = initialOptions(rules);
    this.seats = Array.from({ length: Math.max(rules.min, 3) }, (_, i) =>
      i ? { name: NAMES[i - 1]!, bot: true } : { name: 'You', bot: false },
    );
    this.restore();
    this.snapshot = this.look();
  }

  readonly get = (): Snapshot<State, Move> => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // ---------- Setup ----------

  setSeats(seats: SetupSeat[]) {
    this.seats = seats;
    this.changed();
  }

  addSeat() {
    if (this.seats.length < this.rules.max)
      this.setSeats([...this.seats, { name: this.freeName(this.seats), bot: true }]);
  }

  setOption(id: string, value: number) {
    this.options = { ...this.options, [id]: value };
    if (this.lobby) this.tell(this.lobbyNews());
    this.changed();
  }

  /** Starts on this phone, or for everyone in the lobby. */
  start() {
    const members =
      this.lobby ?? this.seats.map((s, i) => member(s.name.trim() || `Player ${i + 1}`, { bot: s.bot }));
    if (members.length < this.rules.min) return;
    this.refusal = null;
    this.lobby = null;
    this.host = HostGame.start(this.rules, this.device.random, members, this.options);
    this.uncovered = null;
    this.me = this.viewer();
    this.jump(this.host.see(this.seenAs()));
    this.bringUpToDate();
    this.changed();
  }

  // ---------- Playing ----------

  act(move: Move) {
    if (!this.snapshot.moves.length) return;
    this.refusal = null;
    if (this.guest) {
      const { message, update } = this.guest.act(move);
      this.sendToHost({ t: 'move', ...message });
      this.show(update);
    } else {
      this.playAsHost(this.me, move);
    }
    this.changed();
  }

  again() {
    if (this.guest) {
      this.sendToHost({ t: 'again' });
      return;
    }
    if (!this.host || !this.rules.winners(this.host.table.state)) return;
    this.host.again();
    this.uncovered = null;
    this.me = this.viewer();
    this.jump(this.host.see(this.seenAs()));
    this.bringUpToDate();
    this.changed();
  }

  /** The next player holds the phone now. */
  uncover() {
    this.uncovered = this.me;
    this.changed();
  }

  fillIn() {
    const members = this.host?.table.members;
    if (!members) return;
    for (const seat of this.snapshot.missing) Object.assign(members[seat]!, { bot: true, sub: true });
    this.tell({ t: 'people', people: members.map(publicly) });
    this.settle();
    this.changed();
  }

  /** The table finished showing the current step. */
  readonly played = (step: number) => {
    if (!this.playing || step !== this.step) return;
    this.advance();
    this.changed();
  };

  // ---------- Hosting ----------

  invite() {
    const here = this.seats.filter((s) => !s.bot).slice(0, this.rules.max - 1);
    this.lobby = (here.length ? here : [{ name: 'Host', bot: false }]).map((s, i) =>
      member(i === 0 && s.name === 'You' ? 'Host' : s.name.trim() || `Player ${i + 1}`),
    );
    this.refusal = null;
    this.openNew();
    this.changed();
  }

  addBot() {
    if (!this.lobby || this.lobby.length >= this.rules.max) return;
    this.lobby.push(member(this.freeName(this.lobby), { bot: true }));
    this.tell(this.lobbyNews());
    this.changed();
  }

  remove(index: number) {
    const [gone] = this.lobby?.splice(index, 1) ?? [];
    const link = gone?.token ? this.links.get(gone.token) : undefined;
    if (gone?.token && link) {
      this.send(link, { t: 'no', why: 'removed' });
      this.links.delete(gone.token);
      link.close();
    }
    this.tell(this.lobbyNews());
    this.changed();
  }

  // ---------- Joining ----------

  openJoin(code: string) {
    this.setAside();
    this.joining = true;
    this.code = cleanCode(code);
    this.refusal = null;
    const known = this.knownGuest();
    this.name = known.name;
    if (this.code.length === CODE_LENGTH && known.code === this.code) this.join(this.code, known.name);
    this.changed();
  }

  /** The name this phone last joined with. */
  get guestName(): string {
    return this.name || this.knownGuest().name;
  }

  join(code: string, name: string) {
    const known = this.knownGuest();
    this.setAside();
    this.role = 'guest';
    this.joining = true;
    this.code = cleanCode(code);
    this.name = cleanName(name);
    this.token = known.code === this.code && known.token ? known.token : this.randomText(20);
    this.device.store.write('guest', { code: this.code, token: this.token, name: this.name });
    this.guest = new GuestGame(this.rules);
    this.linked = false;
    this.connect((network) =>
      network.join(this.room(), {
        connected: (link) => this.greetHost(link),
        lost: () => {
          this.linked = false;
          this.toHost = null;
          this.changed();
        },
        problem: (problem) => {
          this.problem = problem;
          this.changed();
        },
      }),
    );
    this.changed();
  }

  /** Ends the game on this phone, and for everyone when this phone is the host. */
  leave() {
    if (this.role === 'guest') this.sendToHost({ t: 'leave' });
    if (this.role === 'host') this.tell({ t: 'bye' });
    this.backToSetup(null);
  }

  // ---------- Inside: host ----------

  /** Opens a room with a new code, and picks another one if a different game has it. */
  private openNew() {
    this.open(this.randomText(CODE_LENGTH), () => {
      if (this.links.size) return;
      this.openNew();
      this.changed();
    });
  }

  private open(code: string, taken = () => {}) {
    this.close();
    this.role = 'host';
    this.code = code;
    this.linked = false;
    this.connect((network) =>
      network.host(this.room(), {
        arrive: (link) => this.greetGuest(link),
        status: (up, problem) => {
          this.linked = up;
          this.problem = up ? null : problem;
          this.changed();
        },
        taken,
      }),
    );
  }

  private greetGuest(link: Link) {
    let token: string | null = null;
    const current = () => token !== null && this.links.get(token) === link;
    const dropped = () => {
      if (!token || !current()) return;
      this.links.delete(token);
      this.markAway(token);
    };
    link.listen({
      closed: dropped,
      message: (raw) => {
        const message = readToHost(raw);
        if (!message) return;
        if (message.t === 'hello') {
          if (token) return;
          const why = this.admit(message);
          if (why) {
            this.send(link, { t: 'no', why });
            return;
          }
          token = message.token;
          const old = this.links.get(token);
          this.links.set(token, link);
          if (old) {
            // The same phone, back after a lost connection or with the link open twice.
            this.send(old, { t: 'no', why: 'elsewhere' });
            old.close();
          }
          this.welcome(token);
          return;
        }
        if (!token || !current()) return;
        if (message.t === 'move') this.guestMoves(token, message);
        else if (message.t === 'again') this.again();
        else {
          if (this.lobby) this.lobby = this.lobby.filter((m) => m.token !== token);
          dropped();
          link.close();
        }
      },
    });
  }

  private admit(hello: Extract<ToHost<never>, { t: 'hello' }>): Rejection | null {
    if (hello.version !== this.version()) return 'version';
    const known = this.members().find((m) => m.token === hello.token);
    if (known) {
      known.away = false;
      if (known.sub) Object.assign(known, { bot: false, sub: false });
      if (this.lobby) known.name = hello.name;
      return null;
    }
    if (!this.lobby) return 'started';
    if (this.lobby.length >= this.rules.max) return 'full';
    this.lobby.push(member(hello.name, { token: hello.token }));
    return null;
  }

  private welcome(token: string) {
    if (this.lobby) {
      this.tell(this.lobbyNews());
    } else {
      this.catchUp(token);
      this.tell({ t: 'people', people: this.members().map(publicly) });
      this.settle();
    }
    this.changed();
  }

  private guestMoves(token: string, { n, turn, move }: Extract<ToHost<unknown>, { t: 'move' }>) {
    const seat = this.members().findIndex((m) => m.token === token);
    const player = this.members()[seat];
    if (!this.host || !player) return;
    // A guest sends its last moves again after reconnecting, so this one may have counted already.
    const fresh = n > player.ack;
    if (fresh) player.ack = n;
    const counts = fresh && !player.bot && turn === player.turn;
    if (!counts || !this.playAsHost(seat, move)) {
      // Moves that were made on top of a refused one must not count either.
      if (fresh) player.turn++;
      this.catchUp(token);
    }
    this.changed();
  }

  private playAsHost(seat: Seat, move: unknown): boolean {
    const steps = this.host!.play(seat, move);
    if (!steps) return false;
    this.stopBot();
    const people = this.members().map(publicly);
    this.members().forEach((m, i) => {
      const link = m.token && this.links.get(m.token);
      if (!link) return;
      const seen = steps.map((s) => this.rules.hide(s, i));
      this.send(link, { t: 'state', seat: i, people, ack: m.ack, turn: m.turn, by: seat, steps: seen });
    });
    this.show({ steps: steps.map((s) => this.rules.hide(s, this.seenAs())), jump: false });
    return true;
  }

  /** Sends the whole table to one guest, or to all of them. */
  private catchUp(token: string) {
    const seat = this.members().findIndex((m) => m.token === token);
    const link = this.links.get(token);
    if (!this.host || !link || seat < 0) return;
    const people = this.members().map(publicly);
    const { ack, turn } = this.members()[seat]!;
    this.send(link, { t: 'state', seat, people, ack, turn, by: null, steps: [this.host.see(seat)] });
  }

  private bringUpToDate() {
    for (const token of this.links.keys()) this.catchUp(token);
  }

  private markAway(token: string) {
    const gone = this.members().find((m) => m.token === token);
    if (gone) gone.away = true;
    this.tell(this.lobby ? this.lobbyNews() : { t: 'people', people: this.members().map(publicly) });
    this.changed();
  }

  /** Nothing is moving: hand the phone on, or let a computer player think. */
  private settle() {
    if (!this.host || this.playing) return;
    this.stopBot();
    const viewer = this.viewer();
    if (viewer !== this.me) {
      this.me = viewer;
      this.jump(this.host.see(this.seenAs()));
      return;
    }
    const { state } = this.host.table;
    const seat = this.rules.turn(state).find((s) => this.members()[s]!.bot);
    if (seat === undefined || this.rules.winners(state)) return;
    const alone = this.members().every((m) => m.bot);
    this.stopBot = this.device.after(this.device.pace(), () => {
      const seen = this.host!.see(seat);
      const choice = this.rules.bot(seen, seat, this.device.random);
      // Between rounds the computer waits for people, if there are any.
      const move = choice ?? (alone ? this.rules.moves(seen, seat)[0] : undefined);
      if (move === undefined) return;
      this.members()[seat]!.turn++;
      this.playAsHost(seat, move);
      this.changed();
    });
  }

  private locals(): Seat[] {
    return this.members().flatMap((m, seat) => (m.bot || m.token ? [] : [seat]));
  }

  /** Whose view this phone shows: a local player on turn, or whoever it was before. */
  private viewer(): Seat {
    const locals = this.locals();
    const turn = this.rules.turn(this.host!.table.state).filter((seat) => locals.includes(seat));
    if (turn.length && !turn.includes(this.me)) return turn[0]!;
    return locals.includes(this.me) ? this.me : (locals[0] ?? 0);
  }

  /** With nobody playing on this phone, it may see no hidden cards at all. */
  private seenAs(): Seat {
    return this.locals().length ? this.me : -1;
  }

  // ---------- Inside: guest ----------

  private greetHost(link: Link) {
    this.toHost = link;
    link.listen({
      closed: () => {},
      message: (message) => {
        if (this.toHost === link && isObject(message)) this.hearHost(message as unknown as ToGuest<State>);
      },
    });
    this.sendToHost({ t: 'hello', version: this.version(), token: this.token, name: this.name });
  }

  private hearHost(message: ToGuest<State>) {
    switch (message.t) {
      case 'lobby':
        this.linked = this.joined = true;
        this.problem = null;
        this.people = message.people;
        this.options = message.options;
        this.shown = null;
        break;
      case 'state': {
        const back = !this.linked;
        this.linked = this.joined = true;
        this.problem = null;
        this.me = message.seat;
        this.people = message.people;
        this.show(this.guest!.hear(message));
        if (back) for (const move of this.guest!.unanswered) this.sendToHost({ t: 'move', ...move });
        break;
      }
      case 'people':
        this.people = message.people;
        break;
      case 'no':
        this.backToSetup(message.why);
        return;
      case 'bye':
        this.backToSetup('ended');
        return;
    }
    this.changed();
  }

  // ---------- Inside: what is on screen ----------

  private show({ steps, jump }: Update<State>) {
    if (jump) {
      this.jump(steps.at(-1)!);
      return;
    }
    this.queue.push(...steps);
    if (this.queue.length > LONGEST_QUEUE) this.jump(this.queue.at(-1)!);
    else if (!this.playing) this.advance();
  }

  private jump(state: State) {
    this.queue = [];
    this.shown = state;
    this.scene++;
    this.begin();
  }

  private advance() {
    const next = this.queue.shift();
    if (next !== undefined) {
      this.shown = next;
      this.begin();
      return;
    }
    this.playing = false;
    this.stopLimit();
    this.settle();
  }

  private begin() {
    this.step++;
    this.playing = true;
    this.stopLimit();
    const { step } = this;
    this.stopLimit = this.device.after(STEP_LIMIT, () => this.played(step));
  }

  private look(): Snapshot<State, Move> {
    const { shown, rules, me } = this;
    const members = this.host ? this.members() : null;
    const people = this.role === 'guest' ? this.people : (members ?? this.lobby ?? []).map(publicly);
    const covered = !!members && rules.secret && this.locals().length > 1 && this.uncovered !== me;
    const winners = shown && rules.winners(shown);
    const turn = shown ? rules.turn(shown) : [];
    let moves: Move[] = [];
    if (shown && !this.playing && !(covered && !winners)) {
      if (this.guest) moves = this.linked && !this.guest.waiting ? rules.moves(shown, me) : [];
      else if (this.locals().includes(me)) moves = rules.moves(shown, me);
    }
    return {
      screen: shown ? 'game' : this.lobby ? 'lobby' : this.joining ? 'join' : 'setup',
      role: this.role,
      seats: this.seats,
      options: this.options,
      code: this.code,
      linked: this.role === 'solo' || this.linked,
      joined: this.joined,
      problem: this.problem,
      refusal: this.refusal,
      people,
      me,
      state: shown,
      step: this.step,
      scene: this.scene,
      moves,
      settled: !this.playing,
      turn,
      covered: covered && !winners,
      winners,
      score: shown && rules.score(shown),
      missing: this.role === 'host' ? turn.filter((s) => people[s]?.kind === 'guest' && people[s].away) : [],
    };
  }

  private changed() {
    this.snapshot = this.look();
    // While joining elsewhere, this phone's own saved game stays untouched.
    if (!this.joining) this.save();
    for (const listener of this.listeners) listener();
  }

  // ---------- Inside: connection and storage ----------

  private connect(open: (network: Network) => { close(): void }) {
    let closed = false;
    let opened: { close(): void } | null = null;
    const handle = {
      close() {
        closed = true;
        opened?.close();
      },
    };
    this.network = handle;
    this.device.network().then(
      (network) => {
        if (!closed) opened = open(network);
      },
      () => {
        if (closed) return;
        this.problem = 'no-network';
        this.changed();
      },
    );
  }

  private close() {
    this.network?.close();
    this.network = null;
    this.toHost = null;
    this.links.clear();
    this.joined = false;
    this.problem = null;
  }

  /** Leaves whatever is open on this phone. */
  private setAside() {
    this.close();
    this.stopBot();
    this.stopLimit();
    this.role = 'solo';
    this.code = '';
    this.linked = true;
    this.lobby = null;
    this.host = null;
    this.guest = null;
    this.shown = null;
    this.queue = [];
    this.playing = false;
    this.me = 0;
  }

  private backToSetup(why: Refusal | null) {
    const wasJoining = this.joining;
    this.setAside();
    this.joining = false;
    this.refusal = why;
    if (wasJoining) this.restore();
    this.changed();
  }

  private members(): Member[] {
    return this.host?.table.members ?? this.lobby ?? [];
  }

  private lobbyNews(): ToGuest<State> {
    return { t: 'lobby', people: this.members().map(publicly), options: this.options };
  }

  private send(link: Link, message: ToGuest<State>) {
    link.send(message);
  }

  private sendToHost(message: ToHost<Move>) {
    this.toHost?.send(message);
  }

  private tell(message: ToGuest<State>) {
    for (const link of this.links.values()) this.send(link, message);
  }

  private room() {
    return `${this.rules.id}-${this.code.toLowerCase()}`;
  }

  private version() {
    return `${PROTOCOL}.${this.rules.version}`;
  }

  private randomText(length: number) {
    return Array.from({ length }, () => LETTERS[Math.floor(this.device.random() * LETTERS.length)]).join('');
  }

  private freeName(taken: { name: string }[]) {
    return NAMES.find((name) => !taken.some((t) => t.name === name)) ?? `Player ${taken.length + 1}`;
  }

  private knownGuest(): { code: string; token: string; name: string } {
    const saved = this.device.store.read('guest');
    const text = (key: string) => (isObject(saved) && typeof saved[key] === 'string' ? saved[key] : '');
    return { code: text('code'), token: text('token'), name: text('name') };
  }

  private save() {
    const saved: Saved<State> = {
      version: this.rules.version,
      seats: this.seats,
      options: this.options,
      code: this.role === 'host' ? this.code : '',
      lobby: this.lobby,
      game: this.host?.table ?? null,
    };
    this.device.store.write('game', saved);
  }

  /** Reads this phone's own saved game. Anything from another version is dropped, except names and options. */
  private restore() {
    const saved = this.device.store.read('game') as Partial<Saved<State>> | null;
    if (!isObject(saved)) return;
    const seats = Array.isArray(saved.seats) ? saved.seats : [];
    const usable = seats.filter((s) => isObject(s) && typeof s.name === 'string').slice(0, this.rules.max);
    if (usable.length >= this.rules.min) this.seats = usable.map((s) => ({ name: s.name, bot: !!s.bot }));
    if (isObject(saved.options)) {
      for (const o of this.rules.options) {
        const value = saved.options[o.id];
        if (o.choices.some((c) => c.value === value)) this.options = { ...this.options, [o.id]: value! };
      }
    }
    if (saved.version !== this.rules.version) return;
    if (saved.game) {
      this.host = new HostGame(this.rules, this.device.random, saved.game);
      this.me = this.viewer();
      this.uncovered = null;
      this.jump(this.host.see(this.seenAs()));
    } else if (saved.lobby) {
      this.lobby = saved.lobby;
    }
    if (!saved.code) return;
    for (const m of this.members()) if (m.token) m.away = true;
    this.open(saved.code);
  }
}
