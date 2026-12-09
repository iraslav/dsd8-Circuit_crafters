# tests/conformance/

This directory contains:

- the worked examples from Appendix B.1 and B.2,
- three additional local smoke programs, and
- 40 locally authored T01-T40-style assembly regressions based on the
  specification's published behavior checklist.

Run `python tests/conformance/generate_baseline_suite.py` to regenerate
the T01-T40-style tests and their UART RX fixture. Then run
`python scripts/run_conformance.py` to assemble each program, produce a
golden trace with `tools/dsd8sim.py`, simulate the RTL, and compare traces.
T31 uses fixed switches/buttons stimulus; T40 uses three preloaded UART RX
bytes and checks the transmitted bytes in the simulation model.

These are our own tests, not the instructor's official source programs or
golden traces. They provide regression coverage for the behaviors described
in the public specification but cannot establish an official conformance
score.

T26 uses a self-targeting conditional branch in the not-taken case. A taken
branch to itself cannot execute once and then escape in this ISA without an
external state change, because branch instructions do not modify registers
or flags.
