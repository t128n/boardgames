import type { Device } from '@tabletop/engine/session';
import { settings } from '@tabletop/ui';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or switched off. The game goes on, it just cannot be resumed.
  }
}

/** The names and options from the first version of the game, which lived at another address on this site. */
function firstVersion(id: string): unknown {
  const old = read(`${id}-v1`);
  if (typeof old !== 'object' || old === null || !('seats' in old)) return null;
  return { version: 0, seats: old.seats };
}

/** Unpredictable, because game codes and card orders come from it. */
function random(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
}

export function deviceFor(id: string): Device {
  return {
    random,
    pace: () => (settings.get().fast ? 350 : 700),
    after(ms, run) {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
    store: {
      // The site's first name. Changing it would lose everyone's saved games.
      read: (key) => read(`boardgames-${id}-${key}`) ?? (key === 'game' ? firstVersion(id) : null),
      write: (key, value) => write(`boardgames-${id}-${key}`, value),
    },
    async network() {
      const { createNetwork } = await import('@tabletop/net');
      return createNetwork(networkSettings());
    },
  };
}

/**
 * The public services need no account. To use your own, open the page with ?server=https://your-host:9000/
 * for a PeerJS server, or ?relay=wss://your-broker/mqtt for an MQTT relay. Every phone needs the same address.
 */
function networkSettings() {
  const asked = new URLSearchParams(location.search);
  const relay = asked.get('relay');
  return {
    peerServer: asked.get('server') ?? '',
    relayOnly: asked.has('relay-only'),
    ...(relay === null ? {} : { relays: relay ? [{ kind: 'mqtt' as const, url: relay }] : [] }),
  };
}
