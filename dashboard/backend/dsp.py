"""dsp.py -- the Tunable Digital Filter engine for DSD-8 Studio.

The filter is a pure SOFTWARE feature of the dashboard (per project
clarification): signal processing with numpy/scipy, completely separate
from the Verilog CPU. Design (IIR via second-order sections), apply,
frequency response, FFTs, coefficients and measurable metrics all live
here so the frontend only draws what this module computed.
"""
import time

import numpy as np
from scipy import signal

METHODS = ("butter", "cheby1", "cheby2", "ellip", "bessel")
FTYPES = ["lowpass", "highpass", "bandpass", "bandstop"]


def _sos(method: str, order: int, wn_nyq, btype: str):
    """Design with documented default shaping parameters:
    cheby1/ellip passband ripple rp = 1 dB, cheby2/ellip stopband
    attenuation rs = 40 dB (surface them in the UI if needed later)."""
    if method == "butter":
        return signal.butter(order, wn_nyq, btype=btype, output="sos")
    if method == "cheby1":
        return signal.cheby1(order, 1.0, wn_nyq, btype=btype, output="sos")
    if method == "cheby2":
        return signal.cheby2(order, 40.0, wn_nyq, btype=btype, output="sos")
    if method == "ellip":
        return signal.ellip(order, 1.0, 40.0, wn_nyq, btype=btype, output="sos")
    if method == "bessel":
        return signal.bessel(order, wn_nyq, btype=btype, output="sos", norm="phase")
    raise ValueError(f"unknown method {method!r}")


def design(method: str, ftype: str, order: int, wn_hz, fs: float) -> dict:
    """Design an IIR filter and return SOS + TF coefficients + stability."""
    if method not in METHODS:
        raise ValueError(f"unknown method {method!r}; choose from {sorted(METHODS)}")
    if ftype not in FTYPES:
        raise ValueError(f"unknown filter type {ftype!r}")
    if fs <= 0:
        raise ValueError("sampling frequency must be positive")
    wn = [float(w) for w in (wn_hz if isinstance(wn_hz, (list, tuple)) else [wn_hz])]
    expected = 2 if ftype in ("bandpass", "bandstop") else 1
    if len(wn) != expected:
        raise ValueError(f"{ftype} needs {expected} cutoff value(s), got {len(wn)}")
    for w in wn:
        if not (0 < w < fs / 2):
            raise ValueError(f"cutoff {w} Hz must be between 0 and Nyquist {fs/2}")
    if not (1 <= int(order) <= 10):
        raise ValueError("order must be between 1 and 10")

    wn_nyq = [w / (fs / 2) for w in wn]
    sos = _sos(method, int(order), wn_nyq[0] if expected == 1 else wn_nyq, ftype)
    b, a = signal.sos2tf(sos)
    z, p, k = signal.sos2zpk(sos)
    stable = bool(np.all(np.abs(p) < 1.0))
    return {
        "method": method, "ftype": ftype, "order": int(order),
        "wn_hz": wn, "fs": fs,
        "sos": sos.tolist(),
        "b": b.tolist(), "a": a.tolist(),
        "stable": stable,
        "poles_abs_max": float(np.max(np.abs(p))),
        "n_sections": int(sos.shape[0]),
    }


def apply(x, design: dict, filtfilt: bool = False) -> dict:
    """Filter a signal and compute measurable results (requirement 8)."""
    x = np.asarray(x, dtype=float)
    if x.size < 8:
        raise ValueError("signal too short to filter (need >= 8 samples)")
    sos = np.array(design["sos"])

    t0 = time.perf_counter()
    y = signal.sosfiltfilt(sos, x) if filtfilt else signal.sosfilt(sos, x)
    proc_ms = (time.perf_counter() - t0) * 1000.0

    fs = float(design["fs"])
    n = x.size
    freqs = np.fft.rfftfreq(n, d=1.0 / fs)
    win = np.hanning(n)
    def db(spec):
        mag = np.abs(spec) / (np.sum(win) / 2)
        mag = np.maximum(mag, 1e-12)
        return 20.0 * np.log10(mag)
    fft_in = db(np.fft.rfft(x * win))
    fft_out = db(np.fft.rfft(y * win))

    # component attenuation: peaks of the input spectrum, in vs out
    peaks = []
    if n >= 16:
        idx, props = signal.find_peaks(fft_in, prominence=6.0)
        for i in idx[:8]:
            peaks.append({
                "freq_hz": round(float(freqs[i]), 2),
                "in_db": round(float(fft_in[i]), 2),
                "out_db": round(float(fft_out[i]), 2),
                "attenuation_db": round(float(fft_in[i] - fft_out[i]), 2),
            })

    w, h = signal.freqz_sos(sos, worN=2048, fs=fs)
    return {
        "y": [round(float(v), 8) for v in y],
        "fft_freqs": [round(float(f), 3) for f in freqs],
        "fft_in_db": [round(float(v), 3) for v in fft_in],
        "fft_out_db": [round(float(v), 3) for v in fft_out],
        "resp_freqs": [round(float(f), 3) for f in w],
        "resp_db": [round(float(v), 3) for v in 20.0 * np.log10(np.maximum(np.abs(h), 1e-12))],
        "components": peaks,
        "rms_in": round(float(np.sqrt(np.mean(x ** 2))), 6),
        "rms_out": round(float(np.sqrt(np.mean(y ** 2))), 6),
        "processing_ms": round(proc_ms, 4),
        "filtfilt": filtfilt,
        "n_samples": int(n),
    }


def preset(name: str, fs: float = 1000.0, seconds: float = 1.0) -> dict:
    """Generated test signals with known frequency content (requirement 7)."""
    n = int(fs * seconds)
    t = np.arange(n) / fs
    if name == "sine_mix":
        x = np.sin(2 * np.pi * 5 * t) + np.sin(2 * np.pi * 40 * t) + np.sin(2 * np.pi * 120 * t)
        comps = [5, 40, 120]
    elif name == "sine_noise":
        rng = np.random.default_rng(42)
        x = np.sin(2 * np.pi * 10 * t) + 0.6 * rng.standard_normal(n)
        comps = [10]
    elif name == "sine":
        x = np.sin(2 * np.pi * 10 * t)
        comps = [10]
    elif name == "square":
        x = 0.8 * signal.square(2 * np.pi * 10 * t)
        comps = [10, 30, 50]
    elif name == "triangle":
        x = 0.8 * signal.sawtooth(2 * np.pi * 10 * t, width=0.5)
        comps = [10, 30, 50]
    elif name == "sawtooth":
        x = 0.8 * signal.sawtooth(2 * np.pi * 10 * t, width=1.0)
        comps = [10, 20, 30, 40]
    elif name == "impulse":
        x = np.zeros(n)
        x[min(10, n - 1)] = 1.0
        comps = []
    elif name == "white_noise":
        rng = np.random.default_rng(42)
        x = 0.5 * rng.standard_normal(n)
        comps = []
    elif name == "chirp":
        x = signal.chirp(t, f0=5, f1=150, t1=seconds, method="linear")
        comps = []
    elif name == "step":
        x = np.where(t > seconds / 4, 1.0, 0.0)
        comps = []
    else:
        raise ValueError(f"unknown preset {name!r}")
    return {
        "name": name, "fs": fs, "x": [round(float(v), 8) for v in x],
        "t": [round(float(v), 6) for v in t], "components_hz": comps,
    }


def parse_csv(text: str) -> dict:
    """Parse an uploaded CSV: one numeric column (a header line is skipped)."""
    vals = []
    for line in text.splitlines():
        tok = line.split(",")[0].strip()
        if not tok:
            continue
        try:
            vals.append(float(tok))
        except ValueError:
            if not vals:          # header row before any data
                continue
            raise ValueError(f"non-numeric value in CSV: {tok!r}")
    if len(vals) < 8:
        raise ValueError("CSV needs at least 8 numeric samples")
    return {"x": vals, "n": len(vals)}
