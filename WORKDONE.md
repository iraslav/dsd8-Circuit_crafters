# WORKDONE.md — DSD-8 Processor · Circuit Crafters

> **Handoff document.** If you are an LLM (or a human) joining this project cold, this
> file tells you what the project is, what was built, how it was verified, how it is
> organised, how to run it, and which rules you must not break. It reflects the state
> of the repository as of 2026-11-30 (commit `ddf2384`).

---

## 1. What this project is

The **DSD-8 Processor** is a university team project (Digital System Design, weeks 11–16).
The course froze a specification for a small 8-bit Harvard microprocessor. Every team must
implement **exactly** that specification in Verilog HDL and prove correctness by running the
same assembly programs as every other team and comparing the execution trace, instruction
for instruction, against the instructor's **golden reference simulator** (`tools/dsd8sim.py`).

Team **Circuit Crafters** (3 members):
- **Khan Muhammad** — Member A (Fetch): `prog_counter`, `instr_memory`, `instr_decoder`
- **Ali Hyder Khan** — Member B (Datapath): `register_file`, `alu`, `flags_reg`
- **Mohsin Ali Raza** — Member C (Memory/I/O/Control): `data_memory`, `control_unit`, `io_bus`
- Shared (all members): `dsd8_cpu` integration, `dsd8_top` board top level

Deliverables produced:
1. The complete Verilog RTL implementation (spec-compliant, lint-clean).
2. A full verification campaign (unit testbenches, conformance against the golden model,
   student-written assembly tests, constrained-random ALU verification, integration demos).
3. **DSD-8 Studio** — a FastAPI + React/TypeScript dashboard that runs the real simulator
   on every request and visualises execution cycle by cycle.
4. A **Tunable Digital Filter** — a software (SciPy) feature inside the dashboard, explicitly
   NOT part of the processor hardware.
5. A graded web-page report (`report/index.html`, 18 sections, 17 figures).
6. A PowerPoint presentation (`DSD-8-Processor-Presentation.pptx`, 15 slides) in the repo root.
7. Documentation in `doc/` (design report, verification report, bug log with 18 entries,
   results files, progress log, defence material).

---

## 2. How to use this document

- Read sections 3–4 to understand the machine; section 5 to understand the repo layout;
  section 6 for the verification state; section 7–9 for the dashboard internals;
  section 10 for the rules you must obey while editing; section 11 to run everything.
- Anything number-like in this project (cycles, CPI, pass counts) is **measured**, never
  estimated. If you change RTL or the testbench, re-run the regression (section 11.3) and
  update the affected docs.

---

## 3. The DSD-8 machine (frozen specification, implemented)

- **8-bit Harvard architecture.** Separate instruction and data memories.
- **8 general-purpose registers** R0–R7 (8-bit), two combinational read ports, one
  synchronous write port. Reading and writing the same register in one cycle returns the
  OLD value (requirement R14).
- **Instruction memory**: 512 × 16 bits, loaded via `$readmemh`.
- **Data memory**: 256 × 8 bits, **zero-filled at time 0** so never-written locations read
  0x00 (requirement R16).
- **I/O**: 256 ports with an `io_ready` handshake. The CPU **stretches the current cycle**
  (wait state) while `io_ready` is low. Board ports are always ready; unmapped peripheral
  ports read 0x00 and never stall forever (R19–R21).
- **Flags**: Z, N, C, V — updated ONLY by the eight ALU opcodes ADD, SUB, AND, OR, XOR,
  SHL, SHR, CMP (R3). C=1 after SUB/CMP means **no borrow** (§2.3.1 trap).
- **16 opcodes** (Appendix A): 0x0 NOP, 0x1 LDI rd,imm8, 0x2 LD rd,[rs1], 0x3 ST [rs1],rd,
  0x4 ADD, 0x5 SUB, 0x6 AND, 0x7 OR, 0x8 XOR, 0x9 SHL, 0xA SHR, 0xB CMP, 0xC JMP addr9,
  0xD Bcc (BEQ/BNE/BCS/BCC/BMI/BPL/BVS/BVC), 0xE IO (IN rd,port / OUT port,rd), 0xF HLT.
- **Operand routing (R18)**: read port 1 always = rs1; port 2 = rs2 for R-type, rd for
  ST/OUT data, address = rs1.
- **One shared 9-bit adder** (R15): ADD computes a+b+0; SUB/CMP compute a+~b+1. Shifts
  rotate through carry.
- **Trace format (R22/R23)**: one text line per retired instruction — sequence, PC, IR,
  register-write fields (zero when enable=0), memory-write fields (zero when enable=0),
  and the four flags **after** the instruction.
- **Microarchitecture**: single-cycle core. Fetch, decode, execute and write-back complete
  within one committed clock cycle; the only extra cycles are I/O wait stretches.
  `retire` is combinational in the commit cycle; `halted` is registered (this avoids a
  race in the frozen harness — see section 7.4, bug #3).
- **CPI measurement convention**: cycles counted from the first fetch after reset release
  through the cycle in which `halted` is observed — reset cycles excluded, the single
  post-HLT cycle included, I/O waits included. CPI = total cycles ÷ retired instructions.

---

## 4. Verification status (all actually executed — never claim an unexecuted pass)

| Suite | Result | What it covers |
|---|---|---|
| Unit testbenches (`scripts/run_unit_tests.py`) | **11 / 11** | one self-checking TB per module (R24) |
| Student assembly suite (`run_student_tests.py`) | **10 / 10** | S01–S10, team-written programs with documented expectations |
| Conformance, frozen harness (`run_conformance.py --harness frozen`) | **2 / 2** | Appendix B samples, trace diff byte-for-byte |
| Conformance, fixed harness (`--harness fixed`) | **2 / 2** | same samples through the labelled working copy |
| Integration demos (`run_demo.py`) | **5 / 5** | multiply→LEDs, popcount→7-segment, bubble sort→DMEM/LED/seg/UART, UART hello, simple add — RTL trace identical to golden |
| Demonstration library (`run_library_tests.py`) | **17 / 17** | D01–D12 beginner + A01–A05 advanced programs |
| ALU constrained-random (R25) | **12,136 vectors, 0 mismatches** | corner operands 0x00/0x01/0x7F/0x80/0xFF in both slots |
| Lint | **clean, both tops** | Verilator `--lint-only -Wall` for `dsd8_cpu` and `dsd8_top` |

Measured performance (real runs): bubble sort **CPI 1.002** (535 instr / 536 cycles),
multiply 1.02, popcount 1.04, UART demo 1.14, simple add 1.20 — the extra fraction of a
cycle is the single post-HLT observation cycle.

The confidential instructor suite **T01–T40 was never distributed** to this team and is
**not claimed anywhere**; the conformance runner accepts it unmodified if it ever arrives.

---

## 5. Repository layout

```
dsd8-Circuit_crafters-main/            ← repo root (THIS file lives here)
├── rtl/                               ← the processor (all frozen interfaces)
│   ├── dsd8_cpu.v                     ← core: fetch/decode/execute/write-back + trace
│   ├── dsd8_top.v                     ← board top: LEDs, 7-segment, switches, halted
│   ├── prog_counter.v  instr_memory.v  instr_decoder.v
│   ├── register_file.v  alu.v  flags_reg.v
│   ├── data_memory.v  control_unit.v  io_bus.v
├── sim/
│   ├── tb_dsd8.v                      ← instructor's FROZEN harness (never edited)
│   ├── tb_dsd8_fixed.v                ← labelled working copy, ONE-line #1 fix (see §7.4)
│   ├── tb_frozen_original/  (actually tb/frozen_original/) — pristine copy of the frozen file
│   ├── peripherals.v                  ← instructor-supplied UART/timer/SLOW_ECHO
│   └── tb_dashboard.v                 ← simulation-only instrumented harness (see §8.3)
├── tools/
│   ├── dsd8asm.py                     ← instructor assembler (used for ALL assembly)
│   └── dsd8sim.py                     ← instructor golden reference simulator
├── tests/
│   ├── unit/                          ← 11 self-checking unit testbenches
│   ├── student/                       ← S01–S10 assembly + expectations
│   ├── demo/                          ← 5 integration demo programs
│   └── library/                       ← 12 beginner (D01–D12) + 5 advanced (A01–A05) + catalog.json
├── scripts/
│   ├── run_unit_tests.py  run_student_tests.py  run_conformance.py  run_demo.py
│   ├── run_library_tests.py  run_hlt_race_demo.py
│   ├── generate_timing_figures.py  generate_report_figures.py
├── doc/
│   ├── design_report.md  verification_report.md  bug_log_template.md (18 entries)
│   ├── student_test_results.md  library_test_results.md  conformance_report.txt
│   ├── evaluation_checklist.md  demo_video_script.md  oral_defence_prep.md
│   └── progress_log.md                ← the working log; newest entries at the bottom
├── dashboard/
│   ├── backend/                       ← FastAPI app (main.py, simdrv.py, dsp.py) + work/ cache
│   └── frontend/                      ← React 18 + TypeScript + Vite; built dist/ is served
├── report/
│   ├── index.html                     ← the graded web report (18 sections, 17 figures)
│   └── assets/                        ← dashboard screenshots + generated SVG figures
├── DSD-8-Processor-Presentation.pptx  ← 15-slide deck (large fonts, speaker notes)
├── build/                             ← regenerable unit-test artifacts (not source)
└── WORKDONE.md                        ← this file
```

---

## 6. The dashboard — DSD-8 Studio

### 6.1 Architecture
- **Backend**: FastAPI (`dashboard/backend/main.py`) on port 8010. Serves the built
  frontend from `dashboard/frontend/dist` and exposes the JSON API.
- **Frontend**: React 18 + TypeScript + Vite (`dashboard/frontend/`). A prebuilt `dist/`
  ships with the repo, so Node is only needed to rebuild.
- **Golden rule**: every processor value the UI shows comes from a real `iverilog` run of
  `rtl/` — the backend re-runs the simulator per request. Nothing is cached across runs
  except the compiled simulation binary; nothing is fabricated.

### 6.2 Backend request flow (`dashboard/backend/simdrv.py`)
1. `prepare(source)` — assemble with the instructor's `dsd8asm.py`, cache a padded hex
   image per program hash under `dashboard/backend/work/<md5>/`, compile `rtl/*.v +
   sim/peripherals.v + sim/tb_dashboard.v` into `sim.vvp` (recompiled when the
   `toolchain.version` marker changes).
2. `run_rtl(dir, cycles)` — execute `vvp sim.vvp +cycles=N` with cwd = the work dir
   (N=0 runs to halt), parse the emitted `dashboard.log`.
3. `parse_log()` — turn the trace records into JSON (see §8.3 for the record format).
4. `main.py` endpoints: `/api/load` (name or source), `/api/sim` (re-run to N cycles),
   `/api/assemble` (full diagnostics with line numbers), `/api/programs`, `/api/library`,
   `/api/program-source/{name}`, `/api/verify/run` (really executes the six verification
   scripts + lint, cached 60 s), `/api/filter/*` (design/apply/signal/upload/presets),
   `/api/health`.
5. `_find_tool()` resolves `iverilog`/`vvp`: PATH → `C:\iverilog\bin` → user directory
   (`%USERPROFILE%\iverilog\bin`), with a clear human message when missing.

### 6.3 Frontend pages (one shared simulation, per-page navigation state)
- **Overview** — Demonstration Center: searchable 17-program library with purpose/
  difficulty/expected result, "Assemble & Run" (assembles with the course assembler,
  runs real RTL, checks the LEDs against the documented expectation), run-identity
  labelling, live verification strip.
- **Assembly** — programming workspace: editor with line numbers + syntax highlighting,
  examples loaded from the library, Assemble (full diagnostics) → Run (enforced order),
  Clear/Reset, machine-code listing, errors as "line N: reason", results with golden
  cross-check.
- **Architecture** — cycle-by-cycle block diagram: toolbar (First/Prev/Run-Pause/Next/
  Last, slider, 0.5×–4× playback, Cycle-vs-Instruction step mode, FSM pill RUN/WAIT/HALT),
  highlighting driven ONLY by real control signals, animated data-flow dashes on active
  buses, click-to-inspect with "active this cycle" plus inputs/outputs/communications.
- **Execution** — cycle inspector (11 rows, honest "—" placeholders), human-readable
  cycle description (COMMIT / I/O WAIT / HALTED / IDLE — single-cycle semantics stated),
  digital waveform (15 focused signals, hover tooltips, gaps for not-applicable cycles,
  16–96-cycle zoom, click-a-column to select), instruction timeline generated from the
  retire trace, step controls (Reset / Step cycle / Step instruction).
- **Components** — nine module cards + inspector (live values vs static documentation
  clearly separated).
- **Performance** — measured totals, CPI with the counting convention, instruction mix
  and average-cycles charts, execution breakdown (commits / I/O waits / post-HLT).
- **Verification** — unit, conformance, student, lint and bug-log evidence; "Re-run all
  suites" executes the real scripts; methodology explainer (golden-diff method).
- **Digital Filter** — see section 9.
- **About Project** — objectives, specifications, module descriptions, 16-opcode ISA
  table, verification methodology, team roles, how-to-run, documentation map.
- **Navigation state is independent per page** (Architecture, Execution, Components each
  own their selected cycle; `App.tsx` holds three `useCycleState()` players). A new run
  resets all three to cycle 1. There is NO background auto-run (it raced user actions and
  was deliberately removed).

---

## 7. Simulation instrumentation and important implementation details

### 7.1 Trace records emitted by `sim/tb_dashboard.v`
- `C` (per clock cycle): cyc, imem_addr, imem_data, retire, halted, stall, pc_en, pc_load,
  rf_we, mem_we, io_rd, io_wr, io_port, io_wdata, io_rdata, io_ready, flags_we, wb_sel,
  leds, seg_value, seg_enable, fsm_code (0 run / 1 wait / 2 halt), ALU a/b/result and
  combinational Z/N/C/V, then (appended later) `mem_rdata` (DMEM read data),
  `wb_data` (register write-back mux output), `rf_rd1`/`rf_rd2` (memory address and
  ST write-data buses), `rf_we_q` (gated register write enable). The parser accepts logs
  with or without the appended fields.
- `G` register-file snapshot, `R` retirement, `W` memory write, `S` final state, `D`
  non-zero DMEM, `U` UART bytes, `X` end marker.
- Reset releases on a NEGEDGE after 4 posedges to avoid a same-timestep race.

### 7.2 Work-dir caching rule
`dashboard/backend/work/` caches one compiled `sim.vvp` per program hash. Compilation
happens only when the `toolchain.version` marker (Icarus version string) changes — so if
you edit `sim/tb_dashboard.v` or any RTL file, **delete `dashboard/backend/work/`**
(or the specific hash dir) before restarting, otherwise the stale binary silently runs.

### 7.3 Toolchain
Icarus Verilog **12.0 was rebuilt from official source** (via MSYS2/ucrt64 GCC) into
`C:\Users\kmabr\iverilog\bin` with the MinGW runtime DLLs copied beside it so the install
is self-contained. The backend resolves tools in the order PATH → `C:\iverilog\bin` →
user directory. Earlier development used a system Icarus 14.0 (whose silent ignoring of
nested `-P` overrides caused bug #2 — see §7.4).

### 7.4 Bug log — the honest record (`doc/bug_log_template.md`, 18 entries)
Notable entries (full details with found-by fields in the file):
- **#1** unit TB bit-select on a function call — illegal Verilog-2005 → temp-register fix.
- **#2** conformance runner silently failed under Icarus 14.0 (nested `-P` overrides
  ignored) → portable cwd-based harness driving.
- **#3** the instructor's frozen harness loses the final HLT trace line deterministically
  by cycle parity (`$fclose` vs `$fdisplay` ordering). Handled by keeping the pristine
  original in `tb/frozen_original/` and applying a one-line `#1;` fix ONLY to the labelled
  working copy `sim/tb_dsd8_fixed.v`. Per the team's decision this is fixed and no longer
  surfaced in the dashboard or the report; the internal bug-log entry is retained because
  the course requires an honest bug log.
- **#5** undriven `retire_pc`/`retire_ir` found by lint before simulation.
- **#12** OUT demo vectors hand-encoded with the IN direction bit → corrected words
  0xE510/0xE711.
- **#17/#18** the student suite caught two bugs in its own first version (register reuse;
  miscounted expectation) — fixed and re-run 10/10 in the same commit.
- Pattern: 10 of 18 bugs found by unit tests; integration found nothing (module TBs plus
  a pre-validated harness left nothing to find).

---

## 8. The Tunable Digital Filter (software feature — not processor hardware)

Located in `dashboard/backend/dsp.py` + the Digital Filter page. Explicitly a SciPy
feature of the dashboard; no filter RTL exists and no frozen interface was touched.

- **Signals (8, all genuinely generated, fs- and sample-count-aware)**: sine, sine_mix
  (5/40/120 Hz), square (10 Hz), triangle, sawtooth, step, impulse (unit pulse at sample
  10), white_noise (seeded, reproducible). Plus CSV upload (single numeric column).
- **Design**: scipy.signal SOS IIR — butter, cheby1 (1 dB passband ripple), cheby2
  (40 dB stopband), ellip (1/40 dB), bessel (norm="phase") — low-pass / high-pass /
  band-pass / band-stop, order 1–10, cutoff(s) in Hz, optional zero-phase (sosfiltfilt).
- **Validation** (never silently accept invalid configs): fs > 0, integer order 1–10,
  cutoff below Nyquist fs/2, Wn1 < Wn2 for band filters.
- **Apply**: `sosfilt` (causal) or `sosfiltfilt` (zero-phase); measured RMS in/out,
  processing time, FFT peak table with per-component attenuation.
- **UI**: method one-liners, tooltips, four one-click presets, staleness indicators
  ("settings changed — Design again", result outdated until re-applied, derived from the
  design object's recorded parameters), collapsible coefficient table (b = numerator,
  a = denominator), frequency response + FFT graphs with plain-language explanations.

---

## 9. The graded web report (`report/index.html`, served on port 8011)

18 sections: Introduction (block diagram + KPI scoreboard) · Team (named roles) · Gantt ·
Tools · System design requirements (with evidence) · Tunable Digital Filter (with
generated signal/response figures) · Process of development · Module-by-module
integration (incl. five measured timing diagrams + coverage summary + dashboard
screenshots) · Bugs · Testbench design strategy · Measured performance (CPI table) ·
Other teams' testbenches · Key takeaways · Development-cycle understanding · Challenges ·
References · Conclusion (honest limitations) · **How to run the project**.

- **17 figures**: block diagram, Gantt, two filter charts + signal comparison (generated
  from the real DSP engine by `scripts/generate_report_figures.py`), five measured timing
  diagrams (`scripts/generate_timing_figures.py` from a real trace), verification-results
  chart, and seven real dashboard screenshots (`report/assets/dash_*.png`).
- Smooth scroll-reveal animations with a `prefers-reduced-motion` fallback.
- Every number is regenerated by the scripts from real simulation — nothing hard-coded.

---

## 10. Rules you must not break (hard constraints)

1. **Never modify frozen interfaces**: any port list in `rtl/`, `tools/dsd8asm.py`,
   `tools/dsd8sim.py`, `sim/peripherals.v`, and the frozen harness `sim/tb_dsd8.v`
   (pristine copy preserved in `tb/frozen_original/`).
2. **Never fabricate results**: do not invent cycles, flags, registers, waveforms or
   "PASS" verdicts. If a number is on screen, a script produced it from a real run.
3. **Do not claim the instructor's T01–T40 suite** — it was never distributed.
4. **Do not present the filter as hardware** — it is software (SciPy) inside the dashboard.
5. Keep the **trace format** and the **CPI convention** (§3) exactly as defined.
6. Write all file I/O with `encoding="utf-8"` (a cp1252 issue once truncated the report).
7. After editing `sim/tb_dashboard.v` or RTL: wipe `dashboard/backend/work/` and restart
   the backend (see §7.2).
8. Run `uvicorn` from inside `dashboard/backend/` (the `main:app` import is relative to it).
9. Do not modify the filter's DSP maths merely for UI convenience; improve presentation,
   not measurement.

---

## 11. How to run everything

### 11.1 Start the dashboard (Terminal 1)
```
cd dashboard\backend
python -m uvicorn main:app --port 8010
```
Open http://127.0.0.1:8010 — Overview → Demonstration Center → pick a program →
**Assemble & Run**.

### 11.2 Open the web report (Terminal 2, from repo root)
```
python -m http.server 8011 --directory report
```
Open http://127.0.0.1:8011

### 11.3 Full verification from the CLI (repo root)
```
python scripts/run_unit_tests.py                   # 11 / 11
python scripts/run_student_tests.py                # 10 / 10
python scripts/run_conformance.py --harness frozen #  2 / 2
python scripts/run_conformance.py --harness fixed  #  2 / 2
python scripts/run_demo.py                         #  5 / 5
python scripts/run_library_tests.py                # 17 / 17
```
`scripts/generate_timing_figures.py` and `scripts/generate_report_figures.py`
regenerate the report figures from real data.

### 11.4 Rebuild the dashboard frontend (only if you edit it)
```
cd dashboard/frontend
npm install
npm run build
```

---

## 12. Known limitations (stated honestly)

- All evidence is simulation-based (the course defines this scope; no hardware target).
- The UART **receive** path cannot be exercised against the supplied reference peripheral.
- Measured FFT attenuation rows can show spectral leakage on short records (documented
  metric limitation, not a filter defect).
- The demo video recording and defence rehearsal are team tasks still to be done
  (scripts already exist: `doc/demo_video_script.md`, `doc/oral_defence_prep.md`,
  `doc/evaluation_checklist.md`).
- The dashboard re-runs the simulator per request; large programs are still fast
  (bubble sort ≈ 0.1–1 s wall-clock), but the verification endpoint takes ~20–30 s
  uncached because it re-executes every suite.

---

## 13. Recent history (what happened, newest last)

- Baseline audit → pipeline fixes (bugs #1, #2, #4) → RTL leaf-first implementation →
  integration → conformance green on the first integrated run.
- R15 (single adder) and R18 (operand routing) compliance refactors, fully re-verified.
- Student suite authored; it caught two bugs in its own first version (#17, #18).
- Demos + Demonstration Center + library verification runner (17/17).
- Toolchain restoration: Icarus 12.0 rebuilt from source into the user directory.
- Architecture page cycle-by-cycle navigation upgrade + simulation-only instrumentation
  (FSM code, ALU operands/results).
- Independent per-page cycle navigation + logic-analyzer waveform + instruction timeline.
- Waveform simplified back to a clean flat layout (15 signals, hover tooltips).
- Digital Filter lab polish (8 signals, validation, staleness hints) — an earlier
  stepper/CSV batch on this page was reverted at the team's request.
- Report: 18 sections, 17 figures, animations, run guide; finalization pass (team roles
  confirmed in listed order, own-tests framing, hardware caveat removed, stale files
  deleted — including the pre-redesign nested snapshot and `doc/hlt_race_demo.txt`).
- Presentation added (`DSD-8-Processor-Presentation.pptx`).

---

## 14. Glossary

- **Golden model** — the instructor's Python simulator; the independent source of truth.
- **Conformance** — running the frozen harness and diffing the retired-instruction trace
  byte-for-byte against the golden model.
- **SLOW_ECHO** — instructor reference peripheral on port 0x40 that deliberately holds
  `io_ready` low for 0–7 cycles; exercises the I/O wait stretch.
- **SOS** — second-order sections; the numerically robust IIR filter representation.
- **retire** — the one-cycle pulse committing an instruction (architectural update).
- **frozen harness** — the instructor's testbench (`sim/tb_dsd8.v`), never modified.
- **DSD-8 Studio** — the dashboard application (backend + frontend) built by the team.

*End of WORKDONE.md — everything above reflects the real, verified state of this
repository.*
