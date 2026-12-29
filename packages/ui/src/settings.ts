import { useSyncExternalStore } from 'react';

export interface Settings {
  sound: boolean;
  /** Cards move twice as fast. */
  fast: boolean;
}

// The site was called Board games when phones started saving under this name.
const KEY = 'boardgames-settings';
const listeners = new Set<() => void>();
let current: Settings = { sound: true, fast: false };

try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  current = { sound: saved.sound !== false, fast: saved.fast === true };
} catch {
  // Storage can be switched off. The defaults work without it.
}

export const settings = {
  get: () => current,
  set(change: Partial<Settings>) {
    current = { ...current, ...change };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // See above.
    }
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const useSettings = () => useSyncExternalStore(settings.subscribe, settings.get);
