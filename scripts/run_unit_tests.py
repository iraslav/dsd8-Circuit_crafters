#!/usr/bin/env python3
"""
run_unit_tests.py -- runs every per-module unit testbench under tb/
(everything matching tb_*.v except tb_dsd8.v, which is the conformance
harness and is run separately by run_conformance.py).

Convention (see tb/README.md): a unit testbench prints exactly one of
    TESTBENCH: PASS
    TESTBENCH: FAIL (N errors)
on stdout before finishing. This script compiles each testbench against
every file in rtl/ (simplest thing that works for a project this size),
runs it, and greps for that line.

Exit code is non-zero if any testbench fails, is missing the expected
output line, or does not compile.
"""
import pathlib
import shutil
import subprocess
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
RTL = REPO_ROOT / "rtl"
SIM = REPO_ROOT / "sim"
TB_DIR = REPO_ROOT / "tb"
TB_MODULES = [TB_DIR / name for name in ("alu.v", "flags_reg.v", "register_file.v")]
BUILD_DIR = REPO_ROOT / "build" / "unit"


def run(cmd, **kwargs):
    return subprocess.run(cmd, capture_output=True, text=True, **kwargs)


def main():
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    tb_files = sorted(p for p in TB_DIR.glob("tb_*.v") if p.name != "tb_dsd8.v")

    if not tb_files:
        print(f"no unit testbenches found under {TB_DIR} (expected tb_<module>.v files)")
        sys.exit(0)  # nothing to run yet is not a failure at M1

    for tool in ("iverilog", "vvp"):
        if shutil.which(tool) is None:
            print(f"error: '{tool}' is not installed or not on PATH.", file=sys.stderr)
            print("Install Icarus Verilog first, e.g.: sudo apt-get install iverilog", file=sys.stderr)
            sys.exit(3)

    processor_sources = [str(p) for p in sorted(RTL.glob("*.v"))]
    processor_sources.extend(str(p) for p in TB_MODULES)
    # sim/peripherals.v is included too: integration testbenches (e.g.
    # tb_dsd8_cpu) instantiate the reference peripheral models, and the
    # extra unused module definitions are harmless to every other tb.
    sim_sources = [str(p) for p in sorted(SIM.glob("*.v"))]

    n_pass = 0
    results = []
    for tb_path in tb_files:
        sim_bin = BUILD_DIR / (tb_path.stem + ".vvp")
        compile_cmd = ["iverilog", "-g2005", "-o", str(sim_bin)] + processor_sources + sim_sources + [str(tb_path)]
        r = run(compile_cmd)
        if r.returncode != 0:
            results.append((tb_path.name, "ERROR", f"compile failed:\n{r.stdout}{r.stderr}"))
            continue

        # cwd=BUILD_DIR gives every testbench a stable working directory for
        # any file I/O it does (image files, traces), regardless of where the
        # script itself was invoked from.
        r = run(["vvp", str(sim_bin)], cwd=str(BUILD_DIR))
        output = r.stdout + r.stderr
        if "TESTBENCH: PASS" in output:
            results.append((tb_path.name, "PASS", None))
            n_pass += 1
        elif "TESTBENCH: FAIL" in output:
            fail_line = next((l for l in output.splitlines() if "TESTBENCH: FAIL" in l), "")
            results.append((tb_path.name, "FAIL", fail_line))
        else:
            results.append((tb_path.name, "ERROR",
                             "no TESTBENCH: PASS/FAIL line found -- see tb/README.md for the convention\n" + output))

    print()
    print(f"{'TESTBENCH':30s} RESULT")
    print("-" * 50)
    for name, status, detail in results:
        print(f"{name:30s} {status}")
        if detail:
            for line in detail.splitlines():
                print(f"    {line}")
    print("-" * 50)
    print(f"{n_pass} / {len(results)} passed")
    print()

    sys.exit(0 if n_pass == len(results) else 1)


if __name__ == "__main__":
    main()
