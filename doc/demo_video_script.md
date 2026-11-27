# Demonstration video plan (5–10 minutes)

Companion to the oral defence. Every segment runs **real artifacts** from this
repository — no fabricated data. Suggested total: ~8 minutes 30 seconds.

## Ordered demonstration sequence

| # | Segment | What is shown | Source of truth | Time |
|---|---------|---------------|-----------------|------|
| 1 | Title + project intro | what the DSD-8 is (8-bit Harvard, 16 opcodes, frozen ISA), the one-sentence thesis: *built and proven against a golden trace* | slides from `report/index.html` §1 | 0:45 |
| 2 | Architecture walkthrough | block diagram (Figure 1), fetch path vs execute path, where the control unit sits | `report/index.html` Figure 1 / “Processor Architecture” tab | 1:00 |
| 3 | Program loading + assembler | assemble `tests/demo/demo1_multiply_leds.asm` live; show the listing (addr · word · assembly) | `python tools/dsd8asm.py ... --listing` | 0:45 |
| 4 | Fetch/decode/execute on the dashboard | load demo1 in DSD-8 Studio, step ~10 cycles in the “Execution & Cycles”: PC, IR decode, control signals, retire pulses | dashboard (real iverilog run) | 1:30 |
| 5 | ALU + register changes | single-step an ADD: operands read from ports 1/2 (R18), result + Z N C V written back; freeze frame of the trace line | “Components” tab | 0:45 |
| 6 | Memory + branches | bubble sort demo (demo3): DMEM writes in the state panel in “Execution & Cycles”, taken/not-taken branch, loop timing | dashboard + golden trace | 1:15 |
| 7 | I/O + handshake | demo4 UART "Hi!" on the terminal; SLOW_ECHO stall visible in the waveform lane (`stall=1` while `io_ready=0`) | `scripts/run_demo.py` output + dashboard | 1:00 |
| 8 | Verification results | 11/11 unit TBs, 2/2 conformance byte-identical, ALU coverage counters (12,136 vectors, corners in both slots), lint clean | “Verification & Testing” tab (live script runs) | 1:00 |
| 9 | Performance | CPI 1.002 measured, per-opcode histogram, stall cycles; simulated-vs-wall-clock distinction | “Performance” tab | 0:45 |
| 10 | Filter extension + close | Digital Filter Studio: design a Butterworth LP, apply to sine-mix, show 3.01 dB @ cutoff / 39.7 dB @ 120 Hz; restate separation from the graded CPU | dashboard Filter Studio | 1:00 |

## Speaking script skeleton (per segment: claim → evidence → number)

1. *"We built the exact machine the spec froze — and we can show it is right."*
2. *"Fetch is the top row; everything below commits inside one clock cycle."*
3. *"The assembler is the instructor's; our hex matches Appendix B's bytewise."*
4. *"Each retire pulse is one trace line — the grading contract."*
5. *"ADD reads rs1/rs2 on the two ports (R18) and writes rd — watch the old-value rule."*
6. *"The sort reproduces B.3's documented output exactly: 1 2 3 4 5 7 8 9."*
7. *"io_ready low freezes everything architectural — the request alone stays stable (R19)."*
8. *"Conformance is byte-identical; coverage is printed, not asserted (R25)."*
9. *"CPI is 1.002 — the only stretch is the deliberate I/O wait."*
10. *"The filter lives in the dashboard, in scipy — the CPU's interfaces are untouched."*

## Practical notes

- Record the dashboard at 1280×720 or larger; zoom the browser to ~125% for legibility.
- Pre-warm: run `python scripts/run_demo.py` and start uvicorn before recording.
- Keep the terminal visible for segments 3, 7, 8 (commands + real output).
- If live typing is risky, pre-fill commands and narrate over them.
- Do **not** present the dashboard's cycle-1 snapshot as "state after reset" — it is the
  state entering cycle 1 (explained in the oral-defence material).
