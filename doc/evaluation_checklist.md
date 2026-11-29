# Live evaluation demonstration checklist

Everything below was verified working on 2026-11-27 (final acceptance audit;
see `doc/progress_log.md` and `doc/conformance_report.txt` for the raw runs).
Follow it top-to-bottom in front of the instructor. Nothing needs to be
typed live except where marked.

## Before the examiner arrives (2 minutes)

1. Start the studio:
   `cd dashboard/backend && python -m uvicorn main:app --port 8010`
2. Open **http://127.0.0.1:8010** — the “Home” quick-access run + “Execution & Cycles” tab is visible but disabled
   until a program is loaded (by design: there is no fabricated data to show).
3. Keep one terminal ready with `cd <repo>` (for scripts in section F).

## A. Processor overview (≈2 min)

| Click | Show | Explain |
|---|---|---|
| Library: select **D01 Addition of Two Numbers** → **Assemble & Run** | green badge "51 instructions retired in 52 cycles" | single-cycle core: CPI ≈ 1.0 + 1 halted cycle; RTL ran under iverilog, cross-checked against the golden simulator |
| “Home” quick-access run + “Execution & Cycles” tab | status cards + "Golden reference vs RTL" table | every value comes from the real simulation; LEDs 0x5B both sides (13×7=91) |
| “Processor Architecture” tab | live block diagram | teal-highlighted boxes are active *this cycle*; walk one ADD from PC → decoder → register file → ALU → write-back |

Say: *"Retire is the grading contract — one trace line per instruction, in
program order; the payload fields are zeroed whenever the write-enable is
zero (R23)."*

## B. Cycle-by-cycle control (≈3 min) — load `demo4_uart_hello` first

| Click | Expected | Explain |
|---|---|---|
| “Execution & Cycles” tab | waveform lanes: pc, retire, stall, io_rd, io_wr, halted | the timing picture of a real run |
| **⏮ Reset** | `cycle 1/8`, pc=0x000, ir=1248 (`LDI R1,0x48`), pc_en=1 rf_we=1 wb_sel=2 | reset released on a negedge → cycle 1 is fully settled; the LDI commits *in* cycle 1 |
| **Step cycle ›** | `cycle 2/8`, pc=0x001, ir=E320, **io_wr=1** | OUT 0x20: the write request is visible on the bus |
| **« Step instruction** | `cycle 3/8`, pc=0x002, ir=1269 | jumps to the next retire — instruction-granularity stepping |
| **▶ Run**, then **⏸ Pause** | freezes at an intermediate `cycle n/8` | animation is the recorded simulation, not a re-run |
| **▶ Run** (again) | stops itself at `cycle 8/8`, all control lines 0, ir=0000 | post-HLT frozen cycle; `halted` stays asserted until reset (R8) |
| the state panel in “Execution & Cycles” | R1 = 0x21 (the last character loaded, '!'); DMEM empty | architectural state replayed from the retire stream (R14 semantics preserved) |

## C. Memory + branches (≈2 min) — load `demo3_bubble_sort`

| Click | Expected | Explain |
|---|---|---|
| Load & simulate | "535 retired / 536 cycles" | measured CPI 1.002 |
| Program & Memory | DMEM[0x00..0x07] = `1 2 3 4 5 7 8 9`; DMEM writes history | reproduces Appendix B.3's documented output exactly; self-loading preamble because the ISA has no DMEM preload |
| “Performance” tab | instruction mix + per-opcode average 1.0 cycles | bottlenecks are architectural (no ADDI), not microarchitectural |

Say: *"R7 is permanently occupied holding the constant 1 — that is the
concrete cost of no add-immediate; the one instruction I would add is ADDI."*

## D. Verification evidence (≈2 min)

| Click | Expected | Explain |
|---|---|---|
| “Verification & Testing” tab (wait ~30 s) | 11/11 unit TBs PASS, 2/2 conformance PASS, ALU coverage block, "Bug log: 15 entries" | these are **live re-runs** of the repository's own scripts, not cached screenshots |
| (terminal, if asked) | `python scripts/run_conformance.py` → 2/2 | `doc/conformance_report.txt` holds a saved copy |

Say: *"Two conformance samples are available to us and both are
byte-identical; the official T01–T40 suite has not been distributed and we do
not claim it. The runner takes it unmodified when it arrives."*

## E. I/O handshake (≈1 min)

| Show | Explain |
|---|---|
| demo3/demo4 trace lines for OUT 0x40 / IN 0x40 in `tb_dsd8_cpu` output, or run `python -c` from `doc/progress_log.md` §handshake | SLOW_ECHO stalls 0–7 cycles at random; measured ≥1 wait cycle per access; request held stable; no architectural state changes while waiting (R19–R21) |

## F. Tunable Digital Filter (≈3 min) — “Tunable Digital Filter” tab

| Click | Expected | Explain |
|---|---|---|
| Preset `sine_mix` → method `butter`, type `lowpass`, order 4, Wn 40 → **Design** → **Apply filter →** | component table: 5 Hz 0 dB, 40 Hz 3.01 dB, 120 Hz 39.69 dB; 3 charts render | −3.01 dB *is* the Butterworth cutoff definition — measurable, not decorative; sosfilt (causal) vs filtfilt (zero-phase) toggle |
| Type `highpass`, Wn 30 → Design → Apply | 5 Hz blocked (≈62 dB), 120 Hz passed | response type is adjustable per requirement |
| Type `bandpass` / `bandstop` → Design → Apply | mid-band passed / blocked respectively | scipy SOS form; stability reported per design |
| Paste CSV into the textarea (one numeric column) → **Upload CSV** → Design → Apply | label "uploaded CSV (N samples)"; 100 Hz tone blocked ≈51 dB | own-data filtering; metrics are genuine measurements |
| Method `bessel` / `ellip` | designs stable; ellip bandstop ≥40 dB *inside* the band (edges at −rp per scipy convention) | honest about the Wn convention |
| Performance | processing ≈0.2–7 ms | measured wall-clock, clearly distinct from the CPU's simulated time |

Say: *"The filter is a software feature inside this dashboard — scipy, no
filter RTL, no frozen interface touched; the CPU's conformance evidence is
completely independent."* (Verified: identical processor results before and
after filter operations.)

## G. Reports (≈2 min)

| Open | Point at |
|---|---|
| `report/index.html` | 16 required topics; Gantt (Fig 2); clock-cycle timing diagram (Fig 3); measured performance §11; honest "pending" markers |
| `doc/design_report.md` | microarchitecture justification + 8-entry design-decision record with rejected alternatives |
| `doc/verification_report.md` | test plan, per-module coverage, ALU coverage evidence, closure argument |
| `doc/bug_log_template.md` | 15 entries with honest *found by*: unit-test bugs cost minutes, review bugs cost hours |
| `doc/oral_defence_prep.md` | per-module walk-throughs + the six published sample questions answered |

## Known limitations to state proactively (not hide)

1. **T01–T40 not run** — not distributed; 2/2 available samples + 4/4 demos
   are the evidence; infrastructure proven ready (runner picks them up as-is).
2. **Frozen-harness race (bug #3)** — the HLT trace line can be lost by the
   supplied harness when `retire` is registered; we use combinational retire
   and offer the verified one-line `#1` fix for instructor sign-out.
3. **Simulation only** — no FPGA/board run; 7-segment polarity is a recorded
   bring-up choice; no synthesis/timing closure claim.
4. **UART RX** — the supplied reference peripheral never has a byte waiting,
   so B.4's polling echo is demonstrated TX-only; handshake covered via
   SLOW_ECHO.
5. **Short-record FFT peaks** — the filter's component table uses
   Hanning-windowed FFT peak-finding; sub-record-length signals show leakage
   rows (visible in the CSV demo) — stated as a metric limitation.
