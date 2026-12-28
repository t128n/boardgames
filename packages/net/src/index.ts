import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import { type Link, Wire } from './link.ts';
import { canEncrypt, relayGuest, relayHost } from './relay.ts';
import { itty, mqtt, publicServices } from './services.ts';

export type { Link };

export type Problem = 'no-such-game' | 'no-network' | 'unsupported' | 'slow';

export interface NetSettings {
  /** Your own PeerJS server, such as https://example.com:9000/. Empty uses the free public one. */
  peerServer?: string;
  /** Your own relays: https://ittysockets.com or MQTT over WebSocket. Leave out for the free public ones. */
  relays?: { kind: 'itty' | 'mqtt'; url: string }[];
  /** Skip the direct route. */
  relayOnly?: boolean;
}

/** Mobile networks often block the direct route, so the relay takes over after this long. */
const DETOUR = 3000;
const GIVE_UP = 14_000;

const peerId = (room: string) => `bg-${room}`;

export function createNetwork(settings: NetSettings = {}) {
  const services = settings.relays?.map((r) => (r.kind === 'itty' ? itty : mqtt)(r.url)) ?? publicServices;
  const canRelay = services.length > 0 && canEncrypt();
  const direct = !settings.relayOnly;
  const loadPeer = () => import('peerjs').then((m) => m.Peer);

  return {
    host(
      room: string,
      on: { arrive(link: Link): void; status(up: boolean, problem: Problem | null): void; taken(): void },
    ) {
      let closed = false;
      let peer: Peer | null = null;
      let everOpen = false;
      const up = { direct: false, relay: false };
      const status = (problem: Problem | null = null) => on.status(up.direct || up.relay, problem);
      const relay = canRelay
        ? relayHost(services, room, {
            arrive: on.arrive,
            status: (isUp) => {
              up.relay = isUp;
              if (!closed) status();
            },
          })
        : null;

      const open = async () => {
        const Peer = await loadPeer();
        if (closed) return;
        peer?.destroy();
        const mine = new Peer(peerId(room), peerOptions(settings));
        peer = mine;
        const again = (ms: number) => setTimeout(() => !closed && peer === mine && open(), ms);
        mine.on('open', () => {
          up.direct = everOpen = true;
          status();
        });
        mine.on('connection', (connection) => {
          connection.on('open', () => on.arrive(peerWire(connection)));
        });
        mine.on('disconnected', () => {
          up.direct = false;
          if (closed || peer !== mine) return;
          status();
          setTimeout(() => {
            if (!closed && peer === mine && mine.disconnected && !mine.destroyed) mine.reconnect();
          }, 1500);
        });
        mine.on('error', ({ type }) => {
          if (closed || peer !== mine) return;
          if (type === 'unavailable-id') {
            // After a reload the server may still remember this page. Only a stranger's code is a reason to change.
            if (everOpen || up.relay) again(2500);
            else taken();
          } else if (type === 'browser-incompatible') {
            status('unsupported');
          } else if (SERVER_ERRORS.has(type)) {
            up.direct = false;
            status('no-network');
            again(4000);
          }
        });
      };
      let refusals = 0;
      const taken = () => {
        if (++refusals < 4) setTimeout(() => !closed && open(), 2500);
        else on.taken();
      };
      if (direct) open().catch(() => status('no-network'));

      return {
        close() {
          closed = true;
          relay?.close();
          setTimeout(() => peer?.destroy(), 300);
        },
      };
    },

    join(room: string, on: { connected(link: Link): void; lost(): void; problem(problem: Problem): void }) {
      let closed = false;
      let viaRelay = !direct;
      let stopAttempt = () => {};

      const attempt = () => {
        if (closed) return;
        let done = false;
        let chosen: Wire | null = null;
        let peer: Peer | null = null;
        let relay: { close(): void } | null = null;
        const timers: ReturnType<typeof setTimeout>[] = [];
        const finish = () => {
          done = true;
          for (const t of timers) clearTimeout(t);
          relay?.close();
          setTimeout(() => peer?.destroy(), 300);
        };
        stopAttempt = finish;
        const again = (ms: number) => {
          if (done) return;
          finish();
          if (chosen) on.lost();
          setTimeout(attempt, ms);
        };
        /** The first route to open carries the game. */
        const use = (wire: Wire) => {
          if (done || chosen) {
            wire.close();
            return;
          }
          chosen = wire;
          clearTimeout(timers[1]);
          on.connected(watched(wire, () => again(500)));
        };
        const detour = () => {
          if (done || chosen || relay || !canRelay) return;
          viaRelay = true;
          relay = relayGuest(services, room, { connected: use });
        };
        timers.push(
          setTimeout(detour, viaRelay ? 0 : DETOUR),
          setTimeout(() => {
            on.problem('slow');
            again(0);
          }, GIVE_UP),
        );
        if (!direct) return;
        const dial = async () => {
          const Peer = await loadPeer();
          if (done) return;
          peer = new Peer(peerOptions(settings));
          let dialled = false;
          const mine = peer;
          mine.on('open', () => {
            if (dialled || done) return;
            dialled = true;
            const connection = mine.connect(peerId(room), { reliable: true, serialization: 'json' });
            connection.on('open', () => use(peerWire(connection)));
          });
          mine.on('error', ({ type }) => {
            if (done || chosen) return;
            if (type === 'peer-unavailable') on.problem('no-such-game');
            else if (type === 'browser-incompatible') on.problem('unsupported');
            else if (!canRelay) on.problem('no-network');
            if (canRelay) detour();
            else if (type !== 'browser-incompatible') again(2500);
          });
        };
        dial().catch(detour);
      };
      attempt();

      return {
        close() {
          closed = true;
          stopAttempt();
        },
      };
    },
  };
}

const SERVER_ERRORS: ReadonlySet<string> = new Set([
  'network',
  'server-error',
  'socket-error',
  'socket-closed',
]);

function peerOptions({ peerServer }: NetSettings): PeerOptions {
  const config = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  if (!peerServer) return { config };
  const url = new URL(peerServer);
  const secure = url.protocol === 'https:';
  return {
    config,
    host: url.hostname,
    port: Number(url.port) || (secure ? 443 : 80),
    path: url.pathname,
    secure,
  };
}

function peerWire(connection: DataConnection): Wire {
  const wire = new Wire({
    send: (message) => {
      if (connection.open) connection.send(message);
    },
    close: () => connection.close(),
  });
  connection.on('data', (message) => wire.hear(message));
  connection.on('close', () => wire.lost());
  connection.on('error', () => wire.lost());
  return wire;
}

/** The same link, but also tells `gone` when it is lost. */
function watched(link: Link, gone: () => void): Link {
  return {
    send: (message) => link.send(message),
    close: () => link.close(),
    listen: (on) =>
      link.listen({
        message: on.message,
        closed() {
          on.closed();
          gone();
        },
      }),
  };
}
