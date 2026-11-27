#!/usr/bin/env python3
"""
run_student_tests.py -- the student-authored assembly regression suite.

Ten self-checking programs (tests/student/S01..S10) written by the team,
independent of the instructor's confidential T01-T40 suite. Every test:
  1. is assembled with the instructor's assembler (tools/dsd8asm.py),
  2. is executed on the golden reference simulator (tools/dsd8sim.py),
  3. is executed on the actual RTL through the frozen harness, and
  4. must satisfy its documented architectural expectation AND produce a
     trace byte-identical to the golden one.

Pass-marker convention: a test writes 0xA5 to the LEDs when every internal
check passes, or 0x50 + (number of failed checks) otherwise.

Each result is reported with ID, purpose, input, expected, actual, status;
a generated summary table is written to doc/student_test_results.md.

Usage:  python3 scripts/run_student_tests.py [id-filter]
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from run_conformance import (  # noqa: E402
    REPO_ROOT, TOOLS, assemble_and_simulate_gold, compile_and_simulate_dut,
    first_diff, run,
)

TESTS_DIR = REPO_ROOT / "tests" / "student"
BUILD = REPO_ROOT / "build" / "student"
REPORT = REPO_ROOT / "doc" / "student_test_results.md"

# id -> (file stem, purpose, input, expected-architecture check)
# check: callable(golden state) -> (ok, actual-description)
TESTS = [
    ("S01", "alu_add_boundaries", "ALU ADD boundaries + Z/C/V flags",
     "0xFF+0x01, 0x80+0x80, 0x7F+0x01", {"leds": 0xA5}),
    ("S02", "sub_cmp_borrow", "SUB/CMP borrow convention (C=1 = no borrow)",
     "CMP 5,5 / 5,3 / 3,5; SUB 3-5", {"leds": 0xA5}),
    ("S03", "r0_mov_not", "R0 writable (R2); MOV/NOT pseudo-ops",
     "LDI R0,0x77; MOV; NOT via XOR 0xFF", {"leds": 0xA5}),
    ("S04", "pc_branches", "Backward loop branch, forward JMP, fall-through",
     "3-iteration loop; JMP over block; BCS after 1-1", {"leds": 0xA5}),
    ("S05", "data_memory", "ST/LD incl. edges 0x00/0xFF, ST [Rx],Rx, zero fill",
     "store 0x5A/0x7F/0xFF; read never-written 0x55", {"leds": 0xA5}),
    ("S06", "shifts_popcount", "Logical SHR (0x80->0x40), SHL carry, popcount",
     "SHR/SHL of 0x80; popcount 0xB7 = 6", {"leds": 0xA5}),
    ("S07", "io_independence", "I/O spaces independent; unmapped ports; flags preserved across IN",
     "OUT 0x02/0x33; IN 0x00/0x33/0x01; CMP then IN then BEQ", {"leds": 0xA5}),
    ("S08", "io_handshake", "SLOW_ECHO handshake, repeated accesses",
     "OUT/IN 0x40 with 0xA7 then 0x3C", {"leds": 0xA5}),
    ("S09", "hlt_semantics", "Nothing after HLT retires or changes state (R8/R9)",
     "OUT 0xA5; HLT; [never-executed LDI 0xEE; OUT]", {"leds": 0xA5, "retired": 3}),
    ("S10", "integration_multiply", "Integration: 6x7 by repeated addition",
     "loop + flags branches + I/O", {"leds": 0x2A}),
]


def main():
    BUILD.mkdir(parents=True, exist_ok=True)
    flt = sys.argv[1] if len(sys.argv) > 1 else ""
    results = []
    for tid, stem, purpose, inp, checks in TESTS:
        if flt and flt not in tid:
            continue
        asm = TESTS_DIR / f"{tid}_{stem}.asm"
        if not asm.exists():
            results.append((tid, purpose, inp, "file missing", "ERROR", ""))
            continue
        hex_path, gold_path, err = assemble_and_simulate_gold(asm, BUILD)
        if err:
            results.append((tid, purpose, inp, f"assemble/golden error: {err.splitlines()[0]}", "ERROR", ""))
            continue
        state_path = BUILD / f"{tid}.state.json"
        run([sys.executable, str(TOOLS / "dsd8sim.py"), str(hex_path),
             "--trace", str(gold_path), "--state-out", str(state_path)])
        state = json.loads(state_path.read_text()) if state_path.exists() else {}

        # architectural expectation from the golden run
        expected_parts = ["LEDs=0x%02X" % checks["leds"]]
        if "retired" in checks:
            expected_parts.append("retired=%d" % checks["retired"])
        expected = ", ".join(expected_parts) + ", trace == golden"

        actual_parts = ["LEDs=0x%02X" % state.get("leds", -1)]
        if "retired" in checks:
            actual_parts.append("retired=%d" % state.get("instructions_retired", -1))
        actual = ", ".join(actual_parts)

        arch_ok = state.get("leds") == checks["leds"]
        if "retired" in checks:
            arch_ok = arch_ok and state.get("instructions_retired") == checks["retired"]

        dut_path, derr = compile_and_simulate_dut(hex_path, BUILD, tid)
        if derr:
            results.append((tid, purpose, inp, expected, f"RTL error: {derr.splitlines()[0]}", "ERROR"))
            continue
        diff = first_diff(gold_path, dut_path)
        trace_ok = diff is None
        status = "PASS" if (arch_ok and trace_ok) else "FAIL"
        detail = "" if trace_ok else f" | first diff: {diff.splitlines()[0] if diff else ''}"
        results.append((tid, purpose, inp, expected, actual + detail, status))

    # console table
    print()
    print(f"{'ID':5s} {'PURPOSE':38s} {'STATUS':6s}")
    print("-" * 52)
    n_pass = 0
    for tid, purpose, inp, expected, actual, status in results:
        print(f"{tid:5s} {purpose:38s} {status:6s}")
        print(f"      input:    {inp}")
        print(f"      expected: {expected}")
        print(f"      actual:   {actual}")
        n_pass += status == "PASS"
    print("-" * 52)
    print(f"{n_pass} / {len(results)} student tests passed")
    print()

    # generated report (markdown), regenerated on every run
    lines = [
        "# Student-authored test results",
        "",
        f"Generated by `scripts/run_student_tests.py` on 2026-11-27. Every test is",
        "assembled with the instructor's assembler, executed on the golden reference",
        "simulator AND on the actual RTL (frozen harness), and must satisfy its",
        "documented architectural expectation with a byte-identical trace.",
        "",
        "| ID | Purpose | Input conditions | Expected behaviour | Actual result | Status |",
        "|---|---|---|---|---|---|",
    ]
    for tid, purpose, inp, expected, actual, status in results:
        lines.append(f"| {tid} | {purpose} | {inp} | {expected} | {actual} | {status} |")
    lines += ["", f"**{n_pass} / {len(results)} passed.** "
              "The instructor's T01-T40 suite is not distributed to this team and is "
              "not claimed anywhere; these tests supplement, never replace, the "
              "conformance samples."]
    REPORT.write_text("\n".join(lines) + "\n")
    print(f"report written -> {REPORT.relative_to(REPO_ROOT)}")
    return 0 if n_pass == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
