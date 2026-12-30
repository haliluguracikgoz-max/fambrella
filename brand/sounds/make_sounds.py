"""Makes and checks the five sounds of Fambrella.

    python make_sounds.py            write the WAV files next to this script
    python make_sounds.py --check    measure the files and fail if a rule is broken

Two instruments play everything. The alarm voice (siren, sos) is as loud as a
file can be. The bar, a small struck piece of steel (soft, arrive, urgent), is
the voice of an ordinary day. The levels climb in steps that each seem about
twice as loud on a phone, by estimate: soft and arrive, then urgent, then the
alarms.

Nothing is random, so every run writes the same bytes. Needs Python 3.12 or
later and nothing else.
"""

import argparse
import array
import cmath
import functools
import math
import pathlib
import sys
import wave

HERE = pathlib.Path(__file__).resolve().parent
RATE = 44100
TOP = 18000  # Hz. No partial goes higher, so nothing can fold back as aliasing.
LOUDEST = -1.1  # dBFS. The rule is -1; the rest is room for rounding to 16 bits.


def note(midi):
    """Frequency of a MIDI note: equal temperament, A4 = 440 Hz."""
    return 440 * 2 ** ((midi - 69) / 12)


D5, FS5, A5, BF5, C6, CS6, D6, FS6 = map(note, (74, 78, 81, 82, 84, 85, 86, 90))


def ease(u):
    """From 0 to 1 with no slope at either end."""
    return 0.5 - 0.5 * math.cos(math.pi * u)


# ------------------------------------------------------------ the alarm voice

# One cycle: harmonic, level, phase in turns. Six harmonics spread over several
# critical bands of the ear and sound about twice as loud as a sine of the same
# peak. The phases were searched so that the harmonics do not peak together
# (crest factor 2.2 dB), and the cycle starts at zero.
VOICE = (
    (1, 1.00, 0.029),
    (2, 0.60, 0.884),
    (3, 0.40, 0.205),
    (4, 0.25, 0.795),
    (5, 0.15, 0.999),
    (6, 0.10, 0.129),
)


def voice(turns):
    return sum(level * math.sin(math.tau * (n * turns + phase)) for n, level, phase in VOICE)


def siren():
    """Fast whoops that climb in three waves of a second, each higher than the last.

    Emergency vehicles mostly sweep slowly, or two to four times a second, and
    come down the way they went up. Here it is eight times, and only the climb
    is heard. The note stays below about 2 kHz, because old ears lose the high
    ones first.
    """
    whoops = 8  # per second, so also per wave
    rise = 5  # semitones within one whoop
    climbs = (4, 6, 8)  # semitones from the first to the last whoop of each wave
    back = 0.2  # part of a whoop spent gliding back down: 25 ms

    starts = [climb * step / (whoops - 1) for climb in climbs for step in range(whoops)]
    pitches = []
    for i in range(RATE * len(climbs)):
        whoop, u = divmod(i * whoops / RATE, 1)
        start, following = starts[int(whoop)], starts[int(whoop + 1) % len(starts)]
        if u < 1 - back:
            semitones = start + rise * u / (1 - back)
        else:
            semitones = start + rise + (following - start - rise) * ease((u - 1 + back) / back)
        # A tremble at 70 Hz is heard as roughness, which is what makes a
        # scream hard to ignore. In pitch, unlike in level, it costs no loudness.
        tremble = 1 + 0.04 * math.sin(math.tau * 70 * i / RATE)
        pitches.append(BF5 * 2 ** (semitones / 12) * tremble)

    # The loop closes only if the phase ends where it began, so the pitch is
    # corrected by a hair to fit a whole number of cycles.
    cycles = sum(pitches) / RATE
    correction = round(cycles) / cycles
    out, turns = [], 0.0
    for pitch in pitches:
        out.append(voice(turns))
        turns = (turns + pitch * correction / RATE) % 1
    return scaled(out, LOUDEST, loop=True)


def sos():
    """... --- ... in Morse code, then the usual pause between words.

    Fixed notes, hard edges and silence: everything the siren does not have.
    Short tones seem softer than long ones, so they get the lower note, which
    is the louder one on a phone. The long ones are a tritone above it, the
    interval that rests least.
    """
    unit = 3969  # samples, 90 ms
    edge = 220  # samples, 5 ms: sounds hard, does not click
    out = []
    for length, pitch, pause in ((1, C6, 3), (3, FS6, 3), (1, C6, 7)):
        tone = [voice(pitch * i / RATE % 1) for i in range(length * unit)]
        for i in range(edge):
            tone[i] *= ease(i / edge)
            tone[-1 - i] *= ease(i / edge)
        gap = [0.0] * unit
        out += tone + gap + tone + gap + tone + gap * pause
    return scaled(out, LOUDEST, loop=True)


# -------------------------------------------------------------------- the bar

# A steel bar with free ends rings at these multiples of its note. The higher
# the partial, the sooner it is gone: seconds until it has dropped by 60 dB.
BAR = ((1.000, 0.55), (2.756, 0.20), (5.404, 0.085), (8.933, 0.040))


def strike(out, start, pitch, level, hardness, ring):
    """Adds one stroke at `start` seconds; `ring` stretches the decay.

    A harder mallet leaves the bar sooner and wakes more of the upper partials:
    each is `hardness` times as strong as the one below. Neighbours start in
    opposite directions, so that their peaks do not add up.
    """
    first = round(start * RATE)
    contact = (0.005 - 0.006 * hardness) * RATE  # samples: 4 ms when soft, 2 ms when hard
    for order, (ratio, seconds) in enumerate(BAR):
        if pitch * ratio > TOP:
            break
        strength = level * (-hardness) ** order
        turn = math.tau * pitch * ratio / RATE
        decay = math.log(1000) / (seconds * ring * RATE)
        for i in range(len(out) - first):
            push = ease(i / contact) if i < contact else 1
            out[first + i] += strength * push * math.exp(-decay * i) * math.sin(turn * i)


def finished(out, peak):
    """Fades the faint end of the last ring into 20 ms of true silence."""
    silence, fade = round(0.02 * RATE), round(0.1 * RATE)
    for i in range(silence + fade):
        out[-1 - i] *= ease(max(0, i - silence) / fade)
    return scaled(out, peak)


def soft():
    """The motif, left open: F sharp, then A."""
    out = [0.0] * round(0.72 * RATE)
    strike(out, 0.00, FS5, 0.75, hardness=0.11, ring=0.7)
    strike(out, 0.12, A5, 1.00, hardness=0.11, ring=0.85)
    return finished(out, -7.5)


def arrive():
    """The motif completed: F sharp, A and home to D, into a full D major chord."""
    out = [0.0] * round(1.12 * RATE)
    strike(out, 0.00, FS5, 0.70, hardness=0.16, ring=1.5)
    strike(out, 0.12, A5, 0.80, hardness=0.16, ring=1.5)
    strike(out, 0.24, D6, 1.00, hardness=0.16, ring=1.5)
    strike(out, 0.24, D5, 0.60, hardness=0.16, ring=1.5)
    return finished(out, -9)


def urgent():
    """The motif insisting: three times, in octaves, with a hard mallet, never home."""
    out = [0.0] * round(1.45 * RATE)
    for turn, pair in enumerate(((FS5, A5), (FS5, A5), (A5, CS6))):
        level = 0.9 if turn == 2 else 1.0  # higher notes seem louder
        for step, pitch in enumerate(pair):
            start = 0.315 * turn + 0.105 * step
            strike(out, start, pitch, level, hardness=0.5, ring=1.2)
            strike(out, start, pitch * 2, level * 0.8, hardness=0.5, ring=0.95)
    return finished(out, LOUDEST)


SOUNDS = {'siren': siren, 'sos': sos, 'urgent': urgent, 'soft': soft, 'arrive': arrive}
LOOPS = ('siren', 'sos')


# ------------------------------------------------------------------ measuring

def db(ratio):
    return 20 * math.log10(max(ratio, 1e-9))


def mean_level(x):
    """Root mean square in dBFS."""
    return db(math.sqrt(math.sumprod(x, x) / len(x)))


def true_peak(x, loop):
    """Highest point of the curve through the samples, found by 4x oversampling."""
    reach = 16
    before, after = (x[-reach:], x[:reach]) if loop else ([0.0] * reach, [0.0] * reach)
    padded = [*before, *x, *after]
    highest = max(map(abs, x))
    for quarter in (0.25, 0.5, 0.75):
        distances = [i - quarter for i in range(1 - reach, reach + 1)]
        kernel = [math.sin(math.pi * d) / (math.pi * d) * ease(1 - abs(d) / reach) for d in distances]
        between = (abs(math.sumprod(kernel, padded[i:i + 2 * reach])) for i in range(1, len(x) + 1))
        highest = max(highest, max(between))
    return highest


def scaled(x, peak, loop=False):
    """The same sound with its true peak at `peak` dBFS."""
    gain = 10 ** (peak / 20) / true_peak(x, loop)
    return [v * gain for v in x]


@functools.cache
def twiddles(n):
    return [cmath.rect(1, -math.tau * k / n) for k in range(n // 2)]


def fft(x):
    if len(x) == 1:
        return x
    even = fft(x[0::2])
    odd = [t * v for t, v in zip(twiddles(len(x)), fft(x[1::2]))]
    return [a + b for a, b in zip(even, odd)] + [a - b for a, b in zip(even, odd)]


def shares(x, loop, *bands):
    """Part of the energy in each band (Hz), averaged over overlapping Hann windows."""
    n = 4096
    window = [ease(2 * i / n) for i in range(n)]
    padded = [*x, *x[:n]] if loop else [*[0.0] * n, *x, *[0.0] * n]
    energy = [0.0] * (n // 2)
    for start in range(0, len(padded) - n + 1, n // 2):
        bins = fft([v * w for v, w in zip(padded[start:start + n], window)])
        energy = [e + abs(b) ** 2 for e, b in zip(energy, bins)]
    total = sum(energy) or 1
    return [sum(energy[round(low * n / RATE):round(high * n / RATE)]) / total for low, high in bands]


def steps(x):
    return [b - a for a, b in zip(x, x[1:])]


def steepest(x):
    return max(map(abs, steps(x)), default=0)


def join_of(x):
    """The 5 ms before the join of a loop and the 5 ms after it."""
    return [*x[-220:], *x[:220]]


def seam(x):
    """How rough the join of a loop is: 1 is the roughest place in the 5 ms around it.

    Compares the steps between neighbouring samples (value), then the steps
    between those steps (slope), and so on four times. Only the surroundings
    count, because the loop is steeper elsewhere and a click could hide there.
    """
    around = join_of(x)
    reach = len(around) // 2
    worst = 0.0
    for order in range(1, 5):
        around = steps(around)
        across = around[reach - order:reach]
        beside = around[:reach - order] + around[reach:]
        worst = max(worst, max(map(abs, across)) / (max(map(abs, beside)) or 1e-9))
    return worst


# ------------------------------------------------------------------- checking

SECONDS = {'siren': (2, 4), 'sos': (2, 4), 'urgent': (1, 1.8), 'soft': (0.1, 0.8), 'arrive': (0.8, 1.2)}
COLUMNS = (
    'file', 'seconds', 'kB', 'peak', 'true peak', 'RMS', '1-4 kHz', '>18 kHz', 'offset',
    'join', 'dip', 'ends', 'silence', 'verdict',
)


def load(path):
    """The samples, from -1 to 1. Raises ValueError if the format is not the right one."""
    try:
        with wave.open(str(path), 'rb') as file:
            channels, width, rate, count = file.getparams()[:4]
            samples = file.readframes(count)
    except (wave.Error, EOFError) as error:
        raise ValueError(f'unreadable ({str(error) or "cut short"})') from error
    if (channels, width, rate) != (1, 2, RATE) or not samples:
        raise ValueError(f'{channels} channel(s), {8 * width} bit, {rate} Hz, {count} samples')
    samples = array.array('h', samples)
    if sys.byteorder == 'big':
        samples.byteswap()
    return [v / 32768 for v in samples]


def rules(name, x, size):
    """Everything that is measured: column, value, whether it is fine, what is asked for."""
    loop = name in LOOPS
    shortest, longest = SECONDS[name]
    seconds = len(x) / RATE
    yield 'seconds', f'{seconds:.3f}', shortest <= seconds <= longest, f'{shortest} to {longest}'
    yield 'kB', f'{size / 1000:.0f}', size < 700_000, 'under 700'

    peak, true, rms = db(max(map(abs, x))), db(true_peak(x, loop)), mean_level(x)
    yield 'peak', f'{peak:.2f}', -12 <= peak <= -1, 'from -12 to -1 dBFS'
    yield 'true peak', f'{true:.2f}', true < -0.3, 'below -0.3 dBFS'
    yield 'RMS', f'{rms:.2f}', name != 'siren' or rms > -7, 'above -7 dBFS'

    middle, above = shares(x, loop, (1000, 4000), (TOP, RATE / 2))
    yield '1-4 kHz', f'{middle:.1%}', not loop or middle >= 0.75, 'at least 75 % of the energy'
    yield '>18 kHz', f'{db(above ** 0.5):.0f} dB', above < 1e-6, 'below -60 dB; more is a sign of aliasing'
    offset = abs(math.fsum(x)) / len(x)
    yield 'offset', f'{offset:.5f}', offset < 0.0001, 'below 0.0001'

    if loop:
        join = seam(x)
        yield 'join', f'{join:.2f}', join < 1.1, 'below 1.1, no rougher than what surrounds it'
    if name == 'siren':
        dip = rms - mean_level(join_of(x))
        yield 'dip', f'{dip:.1f} dB', dip < 1, 'below 1 dB: the phase has to close, fading the ends does not count'
    if not loop:
        end = len(x)
        while end and abs(x[end - 1]) < 0.0001:
            end -= 1
        silence = (len(x) - end) / RATE
        step = max(steepest([0.0, *x[:5]]), steepest([*x[:end], 0.0][-2205:]))
        yield 'ends', f'{db(step):.0f} dB', step < 0.002, 'below -54 dB: no step out of silence or into it'
        yield 'silence', f'{silence * 1000:.0f} ms', silence >= 0.01, 'at least 10 ms at the end'


def check():
    """Prints one row per file, then what is wrong. Returns whether all is well."""
    table, complaints = [dict(zip(COLUMNS, COLUMNS))], []
    for name in SOUNDS:
        path = HERE / f'{name}.wav'
        if not path.exists():
            print(f'{path.name} is not there, skipped')
            continue
        try:
            results = list(rules(name, load(path), path.stat().st_size))
        except ValueError as error:
            results = [('format', str(error), False, f'PCM with 1 channel, 16 bit, {RATE} Hz')]
        row = {what: value for what, value, _, _ in results}
        wrong = [f'{what} is {row[what]}, should be {asked}' for what, _, fine, asked in results if not fine]
        table.append(row | {'file': path.name, 'verdict': 'BROKEN' if wrong else 'ok'})
        complaints += [f'{path.name}: {what}' for what in wrong]
    if len(table) == 1:
        complaints.append('Nothing to check. Run make_sounds.py first.')
    else:
        widths = {column: max(len(row.get(column, '-')) for row in table) for column in COLUMNS}
        for row in table:
            print('  '.join(row.get(column, '-').rjust(widths[column]) for column in COLUMNS))
    for complaint in complaints:
        print(complaint)
    return not complaints


def write():
    for name, make in SOUNDS.items():
        samples = array.array('h', (round(v * 32767) for v in make()))
        if sys.byteorder == 'big':
            samples.byteswap()
        path = HERE / f'{name}.wav'
        with wave.open(str(path), 'wb') as file:
            file.setparams((1, 2, RATE, 0, 'NONE', None))
            file.writeframes(samples.tobytes())
        print(path.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Makes the five sounds of Fambrella.')
    parser.add_argument('--check', action='store_true', help='measure the files instead of writing them')
    if parser.parse_args().check:
        sys.exit(0 if check() else 1)
    write()
