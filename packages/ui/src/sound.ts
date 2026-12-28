import { settings } from './settings.ts';

let context: AudioContext | null = null;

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

/** Filtered noise: cards sliding, dice rolling, a pen on paper. */
function noise(pitch: number, length: number, volume: number, wait = 0) {
  const a = audio();
  if (!a) return;
  const size = Math.ceil(a.sampleRate * length);
  const buffer = a.createBuffer(1, size, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 2;
  const source = a.createBufferSource();
  const filter = a.createBiquadFilter();
  const gain = a.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  filter.Q.value = 0.8;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(a.destination);
  source.start(a.currentTime + wait);
}

function tone(pitch: number, length: number, volume: number, wait = 0) {
  const a = audio();
  if (!a) return;
  const start = a.currentTime + wait;
  const oscillator = a.createOscillator();
  const gain = a.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = pitch;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain).connect(a.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

export const sounds = {
  slide: () => noise(1800, 0.16, 0.22),
  turn: () => noise(3600, 0.05, 0.4),
  land: () => noise(900, 0.07, 0.5),
  pen: () => {
    noise(4200, 0.07, 0.3);
    noise(3600, 0.08, 0.3, 0.09);
  },
  dice: () => {
    for (const wait of [0, 0.08, 0.15, 0.25, 0.33]) noise(1100 + Math.random() * 900, 0.05, 0.6, wait);
  },
  good: () => {
    tone(880, 0.25, 0.08);
    tone(1320, 0.4, 0.07, 0.1);
  },
  yourTurn: () => {
    tone(660, 0.12, 0.1);
    tone(880, 0.2, 0.1, 0.11);
  },
  win: () => {
    for (const [i, pitch] of [392, 494, 587, 784].entries()) tone(pitch, 0.45, 0.09, i * 0.12);
  },
};

export type Sound = keyof typeof sounds;
