import { Wire } from './link.ts';
import type { Post, Service } from './services.ts';

/*
 * The relay carries the same messages as a direct link, but through free public services. Anyone can listen in
 * on those, so every message is encrypted and signed with a key made from the room name.
 */

const REDIAL = 1500;
const KNOCK = 1500;

const encode = (text: string) => new TextEncoder().encode(text);

interface Secret {
  room: string;
  key: CryptoKey;
}

async function secretFor(room: string): Promise<Secret> {
  const password = await crypto.subtle.importKey('raw', encode(room), 'PBKDF2', false, ['deriveBits']);
  const recipe = { name: 'PBKDF2', hash: 'SHA-256', salt: encode('boardgames relay'), iterations: 200_000 };
  const bytes = new Uint8Array(await crypto.subtle.deriveBits(recipe, password, 384));
  const id = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', bytes.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { room: `boardgames/${id}`, key };
}

const recipeFor = (topic: string, iv: Uint8Array<ArrayBuffer>) => ({
  name: 'AES-GCM',
  iv,
  additionalData: encode(topic),
});

async function seal(key: CryptoKey, topic: string, message: unknown): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = encode(JSON.stringify(message));
  const sealed = new Uint8Array(await crypto.subtle.encrypt(recipeFor(topic, iv), key, text));
  const all = new Uint8Array(iv.length + sealed.length);
  all.set(iv);
  all.set(sealed, iv.length);
  return all;
}

/** Null when the message is not from this room. */
async function unseal(key: CryptoKey, topic: string, bytes: Uint8Array<ArrayBuffer>): Promise<unknown> {
  try {
    const plain = await crypto.subtle.decrypt(recipeFor(topic, bytes.slice(0, 12)), key, bytes.slice(12));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

/** `n` numbers the messages of a link, so that a missing one is noticed. */
type Frame =
  | { from: string; knock: 1 }
  | { from: string; welcome: 1 }
  | { from: string; end: 1 }
  | { from: string; n: number; message: unknown };

function readFrame(value: unknown): Frame | null {
  if (typeof value !== 'object' || value === null) return null;
  if (!('from' in value) || typeof value.from !== 'string') return null;
  if ('n' in value && typeof value.n !== 'number') return null;
  return 'knock' in value || 'welcome' in value || 'end' in value || 'n' in value ? (value as Frame) : null;
}

/** Listens as `me` on every service, and dials again when one drops. */
function listen(
  services: Service[],
  room: string,
  me: string,
  on: {
    up(service: Service): void;
    down(service: Service): void;
    frame(service: Service, frame: Frame): void;
  },
) {
  const posts = new Map<Service, Post>();
  let closed = false;
  // One queue each way keeps the order while messages are encrypted.
  let outgoing: Promise<void> = Promise.resolve();
  let incoming: Promise<void> = Promise.resolve();
  const secret = secretFor(room);

  const dial = ({ room, key }: Secret, service: Service) => {
    if (closed) return;
    const topic = `${room}/${me}`;
    posts.set(
      service,
      service.connect(topic, {
        up: () => on.up(service),
        down: () => {
          if (closed) return;
          on.down(service);
          setTimeout(dial, REDIAL, { room, key }, service);
        },
        message: (bytes) => {
          incoming = incoming.then(async () => {
            const frame = readFrame(await unseal(key, topic, bytes));
            if (frame && !closed) on.frame(service, frame);
          });
        },
      }),
    );
  };
  secret.then((s) => {
    for (const service of services) dial(s, service);
  });

  return {
    post(service: Service, to: string, frame: Frame) {
      outgoing = outgoing.then(async () => {
        const { room, key } = await secret;
        posts.get(service)?.publish(`${room}/${to}`, await seal(key, `${room}/${to}`, frame));
      });
    },
    close() {
      if (closed) return;
      closed = true;
      outgoing.then(() => {
        for (const post of posts.values()) post.close();
      });
    },
  };
}

/** A numbered link over one service. */
function relayWire(post: (frame: { n: number; message: unknown } | { end: 1 }) => void) {
  let sent = 0;
  let received = 0;
  let ended = false;
  const wire = new Wire({
    send: (message) => post({ n: sent++, message }),
    close: () => {
      if (!ended) post({ end: 1 });
      ended = true;
    },
  });
  return {
    wire,
    get ended() {
      return ended;
    },
    take(frame: Frame) {
      if ('end' in frame) {
        ended = true;
        wire.lost();
      } else if ('n' in frame && frame.n === received) {
        received++;
        wire.hear(frame.message);
      } else if ('n' in frame && frame.n > received) {
        // One went missing. Connecting again brings everything up to date.
        post({ end: 1 });
        ended = true;
        wire.lost();
      }
    },
    drop() {
      ended = true;
      wire.lost();
    },
  };
}

type RelayWire = ReturnType<typeof relayWire>;

/** Encryption is only available on pages served over https, or from this machine. */
export const canEncrypt = () => typeof crypto !== 'undefined' && !!crypto.subtle;

export function relayHost(
  services: Service[],
  room: string,
  on: { arrive(wire: Wire): void; status(up: boolean): void },
) {
  const wires = new Map<string, RelayWire>();
  const up = new Set<Service>();
  const line = listen(services, room, 'host', {
    up(service) {
      up.add(service);
      on.status(true);
    },
    down(service) {
      up.delete(service);
      on.status(up.size > 0);
    },
    frame(service, frame) {
      const { from } = frame;
      const id = `${from} ${service.name}`;
      const known = wires.get(id);
      if ('knock' in frame) {
        if (!known) {
          const wire = relayWire((f) => line.post(service, from, { ...f, from: 'host' }));
          wires.set(id, wire);
          on.arrive(wire.wire);
        }
        line.post(service, from, { from: 'host', welcome: 1 });
      } else if (known) {
        known.take(frame);
        if (known.ended) wires.delete(id);
      } else if (!('end' in frame)) {
        // Left over from before this page was reloaded.
        line.post(service, from, { from: 'host', end: 1 });
      }
    },
  });
  return line;
}

export function relayGuest(services: Service[], room: string, on: { connected(wire: Wire): void }) {
  const me = crypto.randomUUID();
  const wires = new Map<Service, { relay: RelayWire; open: boolean }>();
  let closed = false;
  const line = listen(services, room, me, {
    up(service) {
      const relay = relayWire((f) => line.post(service, 'host', { ...f, from: me }));
      const entry = { relay, open: false };
      wires.set(service, entry);
      const knock = () => {
        if (closed || entry.open || relay.ended || wires.get(service) !== entry) return;
        line.post(service, 'host', { from: me, knock: 1 });
        setTimeout(knock, KNOCK);
      };
      knock();
    },
    down: (service) => wires.get(service)?.relay.drop(),
    frame(service, frame) {
      const entry = wires.get(service);
      if (!entry) return;
      if (!('welcome' in frame)) {
        entry.relay.take(frame);
      } else if (!entry.open) {
        entry.open = true;
        on.connected(entry.relay.wire);
      }
    },
  });
  return {
    close() {
      closed = true;
      line.close();
    },
  };
}
