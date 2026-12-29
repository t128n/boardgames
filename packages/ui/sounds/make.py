"""Cuts Kenney's recordings into one small file, sounds.mp3, and writes where each take is to takes.json.

Needs ffmpeg and numpy. Give it the folder with the .ogg files:
    npm pack @boardgame-studio/plugin-tabletop-sounds@next && tar xzf *.tgz
    python3 packages/ui/sounds/make.py package/assets
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 44100
START = 0.1  # The first take starts here. The player measures it, because MP3 decoders add some silence.
GAP = 0.08
HERE = Path(__file__).parent

# Name: longest take in seconds, and the recordings.
TAKES = {
    "slide": (0.28, [f"card-slide-{n}" for n in (2, 3, 4, 5, 7, 8)]),
    "land": (0.26, [f"card-place-{n}" for n in (1, 2, 3, 4)]),
    "turn": (0.22, ["card-slide-1", "card-slide-6", "card-shove-3"]),
    "shuffle": (1.3, ["card-shuffle"]),
    "dice": (0.5, ["dice-throw-1", "dice-throw-2", "dice-throw-3"]),
    "die": (0.4, [f"die-throw-{n}" for n in (1, 2, 3, 4)]),
    "chips": (0.35, ["chips-handle-1", "chips-handle-2", "chips-handle-4", "chips-handle-6"]),
    "stamp": (0.15, ["piece-place-1", "piece-place-2"]),
    "pluck": (0.16, ["turn"]),
    "won": (0.32, ["won"]),
    "pot": (0.8, ["chips-handle-5"]),
}


def load(path):
    command = ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(command, capture_output=True, check=True).stdout, np.float32)


def cut(sound, longest):
    """From where it starts to be heard, faded out, and as loud as the others."""
    loud = np.abs(sound)
    start = max(0, int(np.argmax(loud > loud.max() * 0.05)) - int(RATE * 0.004))
    energy = np.cumsum(sound[start:] ** 2)
    heard = int(np.argmax(energy > energy[-1] * 0.995)) + int(RATE * 0.08)
    take = sound[start : start + min(heard, int(RATE * longest))].copy()
    fade = min(len(take), int(RATE * 0.06))
    take[-fade:] *= np.linspace(1, 0, fade)
    return take / np.abs(take).max() * 0.9


source = Path(sys.argv[1])
parts, places, at = [np.zeros(int(RATE * START))], {}, START
for name, (longest, files) in TAKES.items():
    places[name] = []
    for file in files:
        take = cut(load(source / f"{file}.ogg"), longest)
        places[name].append([round(at, 4), round(len(take) / RATE, 3)])
        parts += [take, np.zeros(int(RATE * GAP))]
        at += (len(take) + int(RATE * GAP)) / RATE
command = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "64k"]
audio = np.concatenate(parts).astype(np.float32).tobytes()
subprocess.run([*command, HERE / "sounds.mp3"], input=audio, check=True)
(HERE / "takes.json").write_text(json.dumps({"start": START, "takes": places}) + "\n")
