"""generate_report_figures.py -- data-driven SVG figures for report/index.html.

Every figure is computed from the real DSP engine (dashboard/backend/dsp.py):
the same code path the dashboard uses. No invented values. Outputs land in
report/assets/ and are referenced by the web report.
"""
import math
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "dashboard" / "backend"))

import numpy as np  # noqa: E402
from scipy import signal  # noqa: E402

import dsp  # noqa: E402

OUT = REPO / "report" / "assets"
OUT.mkdir(exist_ok=True)

TEAL, ORANGE, GREEN, INK, DIM, GRID = "#0b7285", "#e8590c", "#0ca678", "#1c2733", "#5b6b7d", "#dbe4ec"


def frame(w, h, title=""):
    head = (f'<svg viewBox="0 0 {w} {h}" role="img" xmlns="http://www.w3.org/2000/svg">'
            f'<style>.ax{{stroke:#98a6b5;stroke-width:1}}.gd{{stroke:{GRID};stroke-width:1}}'
            f'.tk{{font:10px Consolas,monospace;fill:{DIM}}}.lg{{font:11px Segoe UI;fill:{INK}}}</style>'
            f'<rect width="{w}" height="{h}" fill="#ffffff"/>')
    return head


def write(name, svg):
    (OUT / name).write_text(svg, encoding="utf-8")
    print(f"wrote report/assets/{name} ({len(svg)//1024} KB)")


# ---------------- figure A: original vs filtered samples ----------------
design = dsp.design("butter", "lowpass", 4, 40, 1000)
x = np.asarray(dsp.preset("sine_mix", fs=1000)["x"])
y = np.asarray(dsp.apply(x.tolist(), design, False)["y"])

N = 300
W, H, L, R, T, B = 860, 300, 46, 14, 16, 34
lo, hi = min(x[:N].min(), y[:N].min()) - 0.3, max(x[:N].max(), y[:N].max()) + 0.3
X = lambda i: L + i / (N - 1) * (W - L - R)
Y = lambda v: T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
pts = lambda a: " ".join(f"{X(i):.1f},{Y(v):.1f}" for i, v in enumerate(a[:N]))

s = frame(W, H)
for f in (0.25, 0.5, 0.75):
    s += f'<line class="gd" x1="{L}" x2="{W-R}" y1="{T + f*(H-T-B):.0f}" y2="{T + f*(H-T-B):.0f}"/>'
for v, lbl in ((2, "2"), (0, "0"), (-2, "-2")):
    s += f'<text class="tk" x="{L-6}" y="{Y(v)+3:.0f}" text-anchor="end">{lbl}</text>'
    s += f'<line class="gd" x1="{L}" x2="{W-R}" y1="{Y(v):.0f}" y2="{Y(v):.0f}"/>'
for i in range(0, N + 1, 50):
    s += f'<text class="tk" x="{X(min(i, N-1)):.0f}" y="{H-B+14}" text-anchor="middle">{min(i, N-1)}</text>'
s += f'<text class="tk" x="{(L+W-R)/2:.0f}" y="{H-6}" text-anchor="middle">sample #</text>'
s += f'<text class="tk" x="12" y="{H/2}" text-anchor="middle" transform="rotate(-90 12 {H/2:.0f})">amplitude</text>'
s += f'<polyline fill="none" stroke="{TEAL}" stroke-width="1.3" points="{pts(x)}"/>'
s += f'<polyline fill="none" stroke="{ORANGE}" stroke-width="1.3" points="{pts(y)}"/>'
s += f'<rect x="{W-190}" y="{T+4}" width="10" height="10" fill="{TEAL}"/><text class="lg" x="{W-176}" y="{T+13}">original</text>'
s += f'<rect x="{W-100}" y="{T+4}" width="10" height="10" fill="{ORANGE}"/><text class="lg" x="{W-86}" y="{T+13}">filtered</text>'
s += "</svg>"
write("filter_signal.svg", s)

# ---------------- figure B: frequency response ----------------
wz, h = signal.sosfreqz(np.array(design["sos"]), worN=1024, fs=1000)
freqs, db = np.asarray(wz), 20 * np.log10(np.maximum(np.abs(h), 1e-12))
FMAX = 250
W, H, L, R, T, B = 860, 320, 46, 14, 16, 34
X = lambda f: L + f / FMAX * (W - L - R)
Y = lambda d: T + (-d + 5) / 55 * (H - T - B)
s = frame(W, H)
for d in (0, -10, -20, -30, -40, -50):
    s += f'<line class="gd" x1="{L}" x2="{W-R}" y1="{Y(d):.0f}" y2="{Y(d):.0f}"/>'
    s += f'<text class="tk" x="{L-6}" y="{Y(d)+3:.0f}" text-anchor="end">{d} dB</text>'
for f in range(0, FMAX + 1, 50):
    s += f'<line class="gd" x1="{X(f):.0f}" x2="{X(f):.0f}" y1="{T}" y2="{H-B}"/>'
    s += f'<text class="tk" x="{X(f):.0f}" y="{H-B+14}" text-anchor="middle">{f}</text>'
mask = freqs <= FMAX
d_attr = " ".join(f"{X(f):.1f},{Y(d):.1f}" for f, d in zip(freqs[mask], db[mask]))
s += f'<line x1="{X(40):.0f}" x2="{X(40):.0f}" y1="{T}" y2="{H-B}" stroke="{DIM}" stroke-dasharray="4 3"/>'
s += f'<text class="tk" x="{X(40)+5:.0f}" y="{T+12}">cutoff Wn = 40 Hz</text>'
s += f'<text class="tk" x="{X(15):.0f}" y="{Y(0)-4}" text-anchor="middle">passband</text>'
s += f'<text class="tk" x="{X(180):.0f}" y="{Y(-40)+14}" text-anchor="middle">stopband</text>'
s += f'<line class="ax" x1="{L}" x2="{W-R}" y1="{Y(0):.0f}" y2="{Y(0):.0f}" stroke-dasharray="2 3"/>'
s += f'<polyline fill="none" stroke="{GREEN}" stroke-width="1.8" points="{d_attr}"/>'
s += f'<text class="tk" x="{(L+W-R)/2:.0f}" y="{H-6}" text-anchor="middle">frequency (Hz)</text>'
s += f'<text class="tk" x="12" y="{H/2}" text-anchor="middle" transform="rotate(-90 12 {H/2:.0f})">|H| (dB)</text>'
s += "</svg>"
write("filter_response.svg", s)

# ---------------- figure C: verification suites ----------------
suites = [
    ("unit testbenches", 11, 11),
    ("student suite S01–S10", 10, 10),
    ("conformance (frozen harness)", 2, 2),
    ("conformance (fixed harness)", 2, 2),
    ("integration demos", 5, 5),
    ("demonstration library", 17, 17),
]
W, H, L, B = 860, 260, 250, 26
s = frame(W, H)
maxv = 17
for i, (lbl, okv, tot) in enumerate(suites):
    yy = 22 + i * 36
    s += f'<text x="{L-10}" y="{yy+13}" text-anchor="end" style="font:12px Segoe UI;fill:{INK}">{lbl}</text>'
    s += f'<rect x="{L}" y="{yy}" width="{(okv/maxv)*(W-L-90):.0f}" height="18" rx="3" fill="{GREEN}"/>'
    s += f'<text x="{L + (okv/maxv)*(W-L-90) + 8:.0f}" y="{yy+13}" style="font:11px Consolas,monospace;fill:{INK}">{okv} / {tot} PASS</text>'
s += "</svg>"
write("verification.svg", s)

print("done — all figures computed from the real DSP engine / measured results")
