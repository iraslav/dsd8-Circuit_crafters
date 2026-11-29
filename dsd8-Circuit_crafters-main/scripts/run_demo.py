#!/usr/bin/env python3
"""
run_demo.py -- Phase 3 integration demonstrations (spec §9.3, item 5).

For every tests/demo/*.asm program this:
  1. assembles it with tools/dsd8asm.py,
  2. runs tools/dsd8sim.py (golden) to get the architectural result,
  3. compiles and runs the RTL through the frozen harness exactly as
     run_conformance.py does, and diffs the traces,
  4. prints the result the way the deliverable asks for it: visible on
     LEDs, the seven-segment display, or the terminal (UART TX log).

Exit code is non-zero if any demo's RTL trace differs from the golden one.

Usage:  python3 scripts/run_demo.py [name-filter]
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from run_conformance import (  # noqa: E402
    REPO_ROOT, TOOLS, TESTS_DIR, BUILD_DIR,
    assemble_and_simulate_gold, compile_and_simulate_dut, first_diff, run,
)

DEMO_DIR = TESTS_DIR.parent / "demo"
BUILD = REPO_ROOT / "build" / "demo"


def visible_results(state):
    """Render the board-visible outcome of a run from the golden state."""
    parts = []
    if state.get("leds") is not None:
        parts.append(f"LEDs = 0x{state['leds']:02X}")
    if state.get("seg_value"):
        en = state.get("seg_enable", 0)
        parts.append(f"7-seg value = 0x{state['seg_value']:02X} "
                     f"(digit(s) enabled: {en:02X})")
    uart = state.get("uart_tx") or []
    if uart:
        text = "".join(chr(b) if 32 <= b < 127 else "." for b in uart)
        parts.append(f"UART TX = {uart} -> \"{text}\"")
    return parts


def main():
    BUILD.mkdir(parents=True, exist_ok=True)
    flt = sys.argv[1] if len(sys.argv) > 1 else ""
    demos = sorted(p for p in DEMO_DIR.glob("*.asm") if flt in p.stem)
    if not demos:
        print(f"no demo programs matching '{flt}' under {DEMO_DIR}", file=sys.stderr)
        return 2

    n_pass = 0
    for asm in demos:
        name = asm.stem
        hex_path, gold_path, err = assemble_and_simulate_gold(asm, BUILD)
        if err:
            print(f"{name:26s} ERROR (assemble/golden): {err}")
            continue
        state_path = BUILD / f"{name}.state.json"
        r = run([sys.executable, str(TOOLS / "dsd8sim.py"), str(hex_path),
                 "--trace", str(gold_path), "--state-out", str(state_path)])
        state = json.loads(state_path.read_text()) if state_path.exists() else {}

        dut_path, err = compile_and_simulate_dut(hex_path, BUILD, name)
        if err:
            print(f"{name:26s} ERROR (RTL): {err}")
            continue
        diff = first_diff(gold_path, dut_path)
        verdict = "PASS" if diff is None else f"FAIL ({diff.splitlines()[0]})"

        retired = len(gold_path.read_text().splitlines())
        print(f"{name:26s} {verdict}   {retired} instructions retired")
        for line in visible_results(state):
            print(f"{'':26s}   {line}")
        if state.get("dmem_nonzero"):
            nz = state["dmem_nonzero"]
            lo = min(int(k) for k in nz)
            hi = max(int(k) for k in nz)
            row = " ".join(f"{nz.get(str(a), 0):d}" for a in range(lo, hi + 1))
            print(f"{'':26s}   DMEM[0x{lo:02X}..0x{hi:02X}] = {row}")
        if diff is None:
            n_pass += 1

    print()
    print(f"{n_pass} / {len(demos)} demos: RTL trace identical to the golden simulator")
    return 0 if n_pass == len(demos) else 1


if __name__ == "__main__":
    sys.exit(main())
