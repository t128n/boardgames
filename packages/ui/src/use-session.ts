import type { Session, Snapshot } from '@boardgames/engine/session';
import { useSyncExternalStore } from 'react';

/** The parts of a page do not know which game they show, so the state and moves stay opaque here. */
export type AnySession = Session<unknown, unknown>;

export function useSession(session: AnySession): Snapshot<unknown, unknown> {
  return useSyncExternalStore(session.subscribe, session.get);
}
