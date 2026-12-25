"""Records the lines in web/src/centre/voice/lines.json that have no recording yet.

Delete the .mp3 of a line you change. Needs ffmpeg, and Python 3.10+ with
    pip install kokoro-onnx soundfile pyworld "setuptools<80"
and the two model files (Apache 2.0) from
    https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0

    python scripts/record-commentary.py <folder with the model files>
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import pyworld
import soundfile
from kokoro_onnx import Kokoro

VOICE = Path(__file__).parent.parent / "web/src/centre/voice"
RATE = 24000
CALM = {"welcome", "freeHit", "lastOver", "inningsEnd"}
# Clears the voice like a commentary box microphone, and gives it a little room.
SOUND = (
    "highpass=f=110,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3000:t=q:w=1:g=4,"
    "acompressor=threshold=-22dB:ratio=4:attack=4:release=90:makeup=8dB,aecho=0.9:0.5:23|41:0.10|0.06,"
    "loudnorm=I=-15:TP=-1.5:LRA=7,silenceremove=start_periods=1:start_threshold=-45dB"
)


def act(audio, semitones, spread):
    """Raises the voice and widens its melody, because the model alone stays too calm for a six."""
    audio = audio.astype(np.float64)
    pitch, times = pyworld.harvest(audio, RATE, f0_floor=60, f0_ceil=420)
    tone = pyworld.cheaptrick(audio, pitch, times, RATE)
    breath = pyworld.d4c(audio, pitch, times, RATE)
    is_voiced = pitch > 0
    height = np.log2(pitch[is_voiced])
    acted = pitch.copy()
    acted[is_voiced] = np.minimum(430, 2 ** (height.mean() + semitones / 12 + (height - height.mean()) * spread))
    return pyworld.synthesize(acted, tone, breath, RATE), np.std(np.log2(acted[is_voiced]))


models = Path(sys.argv[1])
kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
style = kokoro.get_voice_style
lead = 0.6 * style("bm_fable") + 0.4 * style("bm_george")
second = 0.65 * style("hm_omega") + 0.35 * style("bm_lewis")

for topic, lines in json.loads((VOICE / "lines.json").read_text()).items():
    for i, line in enumerate(lines):
        target = VOICE / f"{topic}-{i}.mp3"
        if target.exists():
            continue
        is_second = topic.startswith("after")
        is_calm = is_second or topic in CALM
        takes = []
        for speed in (1.0, 1.06) if is_calm else (1.08, 1.16):
            audio, _ = kokoro.create(line, voice=second if is_second else lead, speed=speed, lang="en-gb")
            takes.append(act(audio, *((0, 1.1) if is_second else (1, 1.15) if is_calm else (3, 1.12))))
        liveliest = max(takes, key=lambda take: take[1])[0]
        with tempfile.NamedTemporaryFile(suffix=".wav") as raw:
            soundfile.write(raw.name, liveliest, RATE)
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw.name, "-af", SOUND, "-ar", str(RATE), "-ac", "1", "-b:a", "56k", str(target)], check=True)
        print(target.name, line)
