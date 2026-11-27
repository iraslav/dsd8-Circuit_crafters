#!/usr/bin/env python3
"""
run_hlt_race_demo.py -- Bug #3 before/after regression demonstration.

The instructor's frozen harness (tb/tb_dsd8.v) closes the trace file at the
same posedge where the trace writer emits the final (HLT) retire line; the
two blocks are unordered, so with a REGISTERED retire the HLT line is lost
whenever the run ends on an even cycle count -- deterministically, not
randomly. The team's CPU is not affected (combinational retire), but a
correct registered-retire design would fail conformance through no fault of
its own.

This script drives a behaviourally correct REGISTERED-retire reference model
(sim/hlt_race_model.v) against both harnesses:
  BEFORE : tb/tb_dsd8.v            (frozen instructor original)
  AFTER  : sim/tb_dsd8_fixed.v     (team's clearly-labelled working copy:
                                    one added `#1;` before $fclose)

Programs (cycle counts chosen to hit both parities):
  P1: HLT                 -> 2 cycles  (even: lost BEFORE)
  P2: NOP; HLT            -> 3 cycles  (odd:  kept BEFORE)
Each case runs 10 times to show the behaviour is deterministic.

Expected result: BEFORE loses the final HLT line for every even-cycle run;
AFTER never loses it. Writes doc/hlt_race_demo.txt. Exit code is non-zero
if the fixed harness ever loses a line.
"""
import pathlib
import shutil
import subprocess
import sys

REPO = pathlib.Path(__file__).resolve().parent.parent
BUILD = REPO / "build" / "hlt_race"
DOC = REPO / "doc" / "hlt_race_demo.txt"
RUNS = 10

PROGRAMS = {           # asm -> (retired instructions, total cycles)
    "P1_hlt_only": ("HLT\n", 1, 2),        # 2 cycles: even -> lost BEFORE
    "P2_nop_hlt": ("NOP\nHLT\n", 2, 3),    # 3 cycles: odd  -> kept BEFORE
}

FROZEN = REPO / "tb" / "tb_dsd8.v"
FIXED = REPO / "sim" / "tb_dsd8_fixed.v"
# NOTE: the model is named `dsd8_cpu` so the frozen harness binds to it; it
# lives OUTSIDE sim/*.v so no other script ever compiles it alongside the
# real rtl/dsd8_cpu.v.
MODEL = REPO / "sim" / "race_demo" / "dsd8_cpu_model.v"
SOURCES = [str(REPO / "rtl" / f) for f in
           ["instr_memory.v", "io_bus.v"]] + [str(REPO / "sim" / "peripherals.v")]


def run_case(tag, harness_path, program):
    d = BUILD / f"{tag}_{program}"
    if d.exists():
        shutil.rmtree(d)
    d.mkdir(parents=True)
    # assemble via a temp file (the assembler needs a file argument)
    asm = d / "p.asm"
    asm.write_text(PROGRAMS[program][0])
    hexf = d / "program.hex"
    subprocess.run([sys.executable, "-I", str(REPO / "tools" / "dsd8asm.py"),
                    str(asm), "-o", str(hexf)], capture_output=True, text=True, check=True)
    # pad to 512 words so $readmemh never sees X
    words = [int(l, 16) for l in hexf.read_text().split()]
    hexf.write_text("".join(f"{w:04X}\n" for w in words + [0] * (512 - len(words))))

    exe = d / "sim.vvp"
    r = subprocess.run(["iverilog", "-g2005", "-o", str(exe)] + SOURCES +
                       [str(harness_path), str(MODEL)], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError("compile failed: " + (r.stdout + r.stderr)[-1500:])

    lost = 0
    total = PROGRAMS[program][1]      # expected trace lines = retired count
    for _ in range(RUNS):
        if (d / "dut.trace").exists():
            (d / "dut.trace").unlink()
        subprocess.run(["vvp", str(exe)], cwd=str(d), capture_output=True, text=True, timeout=120)
        lines = (d / "dut.trace").read_text().splitlines() if (d / "dut.trace").exists() else []
        if len(lines) != total:
            lost += 1
    return lost


def main():
    BUILD.mkdir(parents=True, exist_ok=True)
    rows = []
    before_lost = after_lost = 0
    for program, (_, retired, cycles) in PROGRAMS.items():
        lost_frozen = run_case("before", FROZEN, program)
        lost_fixed = run_case("after", FIXED, program)
        before_lost += lost_frozen
        after_lost += lost_fixed
        rows.append((program, retired, cycles, lost_frozen, lost_fixed))

    out = [
        "Bug #3 -- HLT trace-line race: before/after demonstration",
        "=" * 62,
        "Model: sim/race_demo/dsd8_cpu_model.v (behaviourally correct",
        "       REGISTERED-retire CPU -- the timing that exposes the race)",
        "BEFORE harness: tb/tb_dsd8.v (frozen instructor original, untouched)",
        "AFTER  harness: sim/tb_dsd8_fixed.v (team working copy: one added `#1;`",
        "                before $fclose; instructor approval NOT yet obtained)",
        f"Each case executed {RUNS} times; expected trace lines = retired count.",
        "",
        f"{'program':14s} {'retired':>8s} {'cycles':>7s} {'BEFORE lost':>13s} {'AFTER lost':>12s}",
        "-" * 60,
    ]
    for program, retired, cycles, lf, la in rows:
        out.append(f"{program:14s} {retired:8d} {cycles:7d} "
                   f"{lf:8d}/{RUNS:<4d} {la:8d}/{RUNS:<4d}")
    out += ["-" * 60,
            f"BEFORE: final HLT trace line lost in {before_lost} of {RUNS * len(rows)} runs "
            "-- deterministically, for exactly one cycle parity (which parity loses "
            "depends on the design's retire/halted timing, so different correct CPUs "
            "fail different programs).",
            f"AFTER : final HLT trace line lost in {after_lost} of {RUNS * len(rows)} runs.",
            "",
            "Conclusion: the single `#1;` before $fclose eliminates the race. The",
            "default conformance run still uses the untouched instructor harness;",
            "the fixed copy is used only when explicitly selected (--harness fixed)."]

    text = "\n".join(out)
    print(text)
    DOC.write_text(text + "\n")
    print(f"\nwritten -> {DOC.relative_to(REPO)}")
    return 1 if after_lost else 0


if __name__ == "__main__":
    sys.exit(main())
