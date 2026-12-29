import places from '../sounds/takes.json' with { type: 'json' };
import { settings } from './settings.ts';

/* Recordings of real cards, dice and chips by Kenney (kenney.nl), all in one file. See ../sounds/make.py. */
const FILE = new URL('../sounds/sounds.mp3', import.meta.url).href;

type Name = keyof typeof places.takes;

/** Louder than this is the start of a recording. */
const HEARD = 0.03;
/** Two of the same sound this close together, in seconds, only sound louder. */
const CLOSE = 0.07;
/** A sound that was not ready in time, in milliseconds, is left out. */
const LATE = 250;

let context: AudioContext | null = null;
let recording: Promise<{ buffer: AudioBuffer; shift: number }> | null = null;
const latest = new Map<Name, number>();

function audio(): AudioContext | null {
  // Browsers refuse sound until the page has been tapped.
  if (!settings.get().sound || navigator.userActivation?.hasBeenActive === false) return null;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    return context;
  } catch {
    return null;
  }
}

async function load(a: AudioContext) {
  const response = await fetch(FILE);
  if (!response.ok) throw new Error(`No sounds: ${response.status}`);
  const buffer = await a.decodeAudioData(await response.arrayBuffer());
  // Decoders put a different bit of silence in front, so find the first recording.
  const first = buffer.getChannelData(0).findIndex((level) => Math.abs(level) > HEARD);
  return { buffer, shift: Math.max(0, first / buffer.sampleRate - places.start) };
}

async function play(name: Name, volume: number, { rate = 1, wait = 0 } = {}) {
  const a = audio();
  if (!a) return;
  const asked = performance.now();
  recording ??= load(a);
  try {
    const { buffer, shift } = await recording;
    if (performance.now() - asked > LATE) return;
    const at = a.currentTime + wait;
    if (Math.abs(at - (latest.get(name) ?? -1)) < CLOSE) return;
    latest.set(name, at);
    const takes = places.takes[name];
    const [start, length] = takes[Math.floor(Math.random() * takes.length)] as [number, number];
    const source = a.createBufferSource();
    const gain = a.createGain();
    source.buffer = buffer;
    // No two cards sound the same.
    source.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    gain.gain.value = volume;
    source.connect(gain).connect(a.destination);
    source.start(at, start + shift, length);
  } catch {
    // Try again with the next sound, for example when the connection is back.
    recording = null;
  }
}

/** Gets the recordings ready with the first tap, so the first card already sounds. */
export function prepareSounds() {
  const a = audio();
  if (a) recording ??= load(a);
  recording?.catch(() => {
    recording = null;
  });
}

export const sounds = {
  slide: () => play('slide', 0.35),
  turn: () => play('turn', 0.4),
  land: () => play('land', 0.4),
  shuffle: () => play('shuffle', 0.4),
  /** A number marked on the sheet. */
  stamp: () => play('stamp', 0.45),
  dice: () => {
    void play('dice', 0.55);
    void play('die', 0.4, { wait: 0.14 });
    void play('die', 0.35, { wait: 0.3 });
  },
  /** A trick, a cleared column, a finished pile. */
  good: () => play('chips', 0.45),
  yourTurn: () => play('pluck', 0.35),
  win: () => {
    void play('won', 0.28);
    void play('pot', 0.4, { wait: 0.25 });
  },
};

export type Sound = keyof typeof sounds;
