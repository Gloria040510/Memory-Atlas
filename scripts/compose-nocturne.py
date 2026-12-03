"""Render the original 82-second score as stereo PCM. Requires numpy and scipy."""
import sys
from math import pi
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

rate = 32000
duration = 82
mix = np.zeros((rate * duration, 2))
rng = np.random.default_rng(1224)


def voice(start, span, midi, level, pan, instrument):
    offset = round(start * rate)
    t = np.arange(min(round(span * rate), len(mix) - offset)) / rate
    freq = 440 * 2 ** ((midi - 69) / 12)
    phase = 2 * pi * freq * t
    if instrument == "strings":
        envelope = np.sin(pi * t / span) ** 1.55
        signal = np.zeros_like(t)
        for detune in (-0.0022, 0.0017):
            bow = phase * (1 + detune) + 0.12 * np.sin(2 * pi * 4.85 * t + midi)
            for harmonic, amplitude in enumerate((0.80, 0.39, 0.23, 0.14, 0.075, 0.034), 1):
                signal += amplitude * np.sin(harmonic * bow + harmonic * 0.27)
        signal *= 0.53 + 0.04 * np.sin(t * 1.51)
    else:
        bell = instrument == "bell"
        signal = np.zeros_like(t)
        for ratio, amplitude, decay in ((1, 1, 2.1), (2.007, .35, 1.3), (2.71 if bell else 3.013, .16, .9), (4.12 if bell else 4.023, .10, .6)):
            signal += amplitude * np.sin(phase * ratio) * np.exp(-t / (decay * (1.55 if bell else 1)))
        envelope = (1 - np.exp(-t / .012)) * np.minimum(1, (span - t) / .35)
    mix[offset:offset + len(t)] += (signal * envelope * level)[:, None] * np.sqrt([(1 - pan) / 2, (1 + pan) / 2])


# A suspended D pedal opens into a wider string voicing, then resolves to D major.
chords = [(38, 45, 53, 64), (34, 46, 53, 60), (41, 48, 57, 64),
          (36, 43, 55, 62), (31, 46, 53, 62), (34, 48, 57, 65),
          (33, 45, 52, 62), (38, 45, 54, 64)]
for bar, chord in enumerate(chords):
    for i, note in enumerate(chord):
        voice(bar * 9.3 + .38 * i, 12.5, note, [.125, .084, .065, .043][i], [-.22, .28, -.48, .47][i], "strings")

for start, midi in [(2, 69), (4.6, 65), (8, 64), (17, 62), (22, 65), (24.8, 69), (29.6, 67),
                    (37.5, 62), (40.1, 65), (44, 69), (48.7, 72), (52.5, 74), (58.6, 69),
                    (63, 67), (68, 66), (72.8, 64), (76, 62)]:
    voice(start, 5.9, midi, .12, -.26, "piano")
for start, midi in [(7.4, 81), (26.9, 76), (49.5, 81), (54.4, 86), (73, 78)]:
    voice(start, 7.2, midi, .051, .42, "bell")

# Independent diffuse late reflections give the bells width without repeated echoes.
t = np.arange(rate * 3) / rate
for channel in range(2):
    impulse = sosfilt(butter(2, 3600, fs=rate, output="sos"), rng.normal(size=len(t)))
    impulse *= np.exp(-t / .72) * (1 - np.exp(-t / .09))
    impulse /= np.linalg.norm(impulse)
    mix[:, channel] += .28 * fftconvolve(mix[:, channel], impulse)[:len(mix)]
mix[-4 * rate:] *= np.linspace(1, 0, 4 * rate)[:, None]
wavfile.write(sys.argv[1], rate, np.int16(mix / np.max(np.abs(mix)) * 24900))
