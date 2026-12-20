#!/usr/bin/env python3
"""Render report PNGs from real Icarus Verilog VCD transitions."""

import argparse
import sys
from pathlib import Path

import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import server  # noqa: E402


SIGNALS = ("Clock", "PC", "FSM_state", "Retire", "MOSI", "MISO", "SCLK", "CS_n")
STATE_NAMES = {"0x0": "FETCH", "0x1": "EXECUTE", "0x2": "HALT"}


def parse_number(value: str) -> int:
    if value.startswith("0x"):
        return int(value, 16)
    if value in {"0", "1"}:
        return int(value)
    return 0


def signal_values(waveform: dict, name: str) -> tuple[list[float], list[int]]:
    signal = next(item for item in waveform["signals"] if item["name"] == name)
    times = [item["time"] / 1000.0 for item in signal["transitions"]]
    values = [parse_number(item["value"]) for item in signal["transitions"]]
    return times, values


def draw_signal(ax, waveform: dict, name: str, end_ns: float) -> None:
    times, values = signal_values(waveform, name)
    ax.step(times, values, where="post", linewidth=1.7, color="#55e7a2")
    ax.set_xlim(0, end_ns)
    ax.set_ylabel(name, rotation=0, labelpad=52, va="center", fontsize=9)
    ax.tick_params(axis="x", labelbottom=False)
    ax.tick_params(axis="y", length=0)
    ax.grid(axis="x", color="#314a60", linewidth=0.7)
    ax.set_facecolor("#0d1923")

    if name == "PC":
        ax.set_ylim(-0.5, max(7.5, max(values) + 0.5))
        ax.set_yticks([])
        for time, value in zip(times, values):
            if time <= end_ns:
                ax.text(time, value + 0.18, f"0x{value:03X}", fontsize=7, color="#69b9ff")
    elif name == "FSM_state":
        ax.set_ylim(-0.5, 2.5)
        ax.set_yticks([])
        for time, value in zip(times, values):
            label = STATE_NAMES.get(f"0x{value}", "")
            if label and time <= end_ns:
                ax.text(time, value + 0.12, label, fontsize=7, color="#69b9ff")
    else:
        ax.set_ylim(-0.25, 1.25)
        ax.set_yticks([0, 1])
        ax.set_yticklabels(["0", "1"], fontsize=7)


def render(vcd_path: Path, output_path: Path, title: str) -> None:
    waveform = server.parse_vcd(vcd_path)
    end_ns = waveform["end_time"] / 1000.0

    fig, axes = plt.subplots(
        len(SIGNALS),
        1,
        figsize=(14, 8),
        sharex=True,
        gridspec_kw={"hspace": 0.12},
    )
    fig.patch.set_facecolor("#09141d")
    fig.suptitle(title, x=0.07, y=0.965, ha="left", color="#e6eef6", fontsize=15)
    fig.text(
        0.07,
        0.935,
        f"Real Icarus Verilog VCD · {end_ns:.0f} ns · 1 ps timescale",
        ha="left",
        color="#92a8bb",
        fontsize=8,
    )

    for ax, name in zip(axes, SIGNALS):
        draw_signal(ax, waveform, name, end_ns)
        ax.spines[:].set_visible(False)
        ax.set_xlim(0, end_ns)

    axes[-1].tick_params(axis="x", labelbottom=True)
    axes[-1].set_xlabel("Time (ns)", color="#92a8bb", fontsize=9)
    axes[-1].tick_params(axis="x", colors="#92a8bb", labelsize=8)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output_path, dpi=160, facecolor=fig.get_facecolor(), bbox_inches="tight")
    plt.close(fig)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vcd", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--title", required=True)
    args = parser.parse_args()
    render(args.vcd, args.output, args.title)


if __name__ == "__main__":
    main()
