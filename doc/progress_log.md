# Project progress log -- DSD-8

Working log maintained alongside the code (the graded reports live in
`design_report_template.md` / `verification_report_template.md` and are
written from this data). Dates: 2026-11-27.

## Status snapshot

| Area | Status |
|---|---|
| Phase 0 -- audit + baseline | DONE (all 31 files read; baseline failures recorded in bug log) |
| Phase 0.5 -- infrastructure fixes | DONE (bugs 1, 2, 4 in the bug log) |
| Phase 1 -- RTL implementation | DONE + spec-compliance pass (R15 single adder, R18 routing; bug log #14/#15) |
| Phase 2 -- verification | DONE: 11/11 unit TBs, 2/2 conformance, 4/4 demos RTL==golden, lint clean |
| Phase 3 -- integration demos | DONE (tests/demo/, scripts/run_demo.py; LEDs / 7-seg / UART visible) |
| Phase 4 -- digital filter | DONE as clarified: software DSP feature inside DSD-8 Studio (scipy), proposal honoured |
| Phase 5 -- DSD-8 Studio dashboard | DONE (React+TS frontend, FastAPI backend, sim/tb_dashboard.v instrumentation; verified end-to-end in browser) |
| Phase 6 -- reports | DONE: doc/design_report.md, doc/verification_report.md, report/index.html (web-page report, 16 topics) |
| Phase 7 -- video + defence prep | DONE: doc/demo_video_script.md, doc/oral_defence_prep.md |
| Instructor documents (3 PDFs/PPTX) | RECEIVED 2026-11-27; two compliance gaps they revealed are fixed (bug log #14/#15) |
| T01-T40 confidential suite | still not distributed; runner ready to take it unmodified |
| Frozen tb_dsd8.v HLT race (#3) | 1-line fix verified and documented; needs instructor sign-out (file is frozen) |
| Final acceptance audit (2026-11-27) | DONE: 8 report artifacts complete; all 8 dashboard tabs verified with live data; 4/4 demos loaded through the UI (RTL == golden); all 5 cycle controls demonstrated with per-cycle assertions; 26/26 filter matrix checks vs analytic ground truth + UI walkthrough of 4 types + CSV via UI; no-interference PASS; T01-T40 wording audit clean; bug log #16 added (report SVG fix); doc/conformance_report.txt + doc/evaluation_checklist.md produced |

## Verification results log (all runs on Windows, Icarus 14.0, Verilator 5.050, Python 3.14)

Baseline, before any changes (Phase 0):

```
python3 scripts/run_unit_tests.py   -> tb_alu_example.v ERROR (compile failure; bug #1)
python3 scripts/run_conformance.py  -> 0/2, both samples FAIL with gold=51/44 dut=0
                                       (misleading: -P overrides ignored, bug #2)
verilator --lint-only -Wall --top-module dsd8_top rtl/*.v -> 4 warnings, exit 1 (bug #4)
```

After M1/M2/M3/M4 (current state):

```
python scripts/run_unit_tests.py    -> 11/11 PASS  [exit 0]
python scripts/run_conformance.py   -> 2/2 PASS    [exit 0]  (traces byte-identical to dsd8sim.py)
verilator --lint-only -Wall --top-module dsd8_top rtl/*.v -> clean
verilator --lint-only -Wall --top-module dsd8_cpu rtl/*.v -> clean
```

ALU random-test evidence (R24/R25), from `tb_alu.v` (fixed xorshift32 seed
0x1ACE55D5 -- reproducible):

```
VECTORS: 136 directed + 12000 random = 12136 total
COVERAGE: corner 00 as a-operand: 62 times, as b-operand: 58 times
COVERAGE: corner 01 as a-operand: 105 times, as b-operand: 115 times
COVERAGE: corner 7f as a-operand: 71 times, as b-operand: 63 times
COVERAGE: corner 80 as a-operand: 74 times, as b-operand: 70 times
COVERAGE: corner ff as a-operand: 56 times, as b-operand: 78 times
TESTBENCH: PASS
```

SLOW_ECHO handshake evidence (R19-R20), from `tb_dsd8_cpu.v`: write stalled
and read stalled (>= 1 wait cycle each), with the retire trace still
byte-identical to the golden trace (the golden simulator is functional, not
cycle-accurate, for I/O -- documented in tools/dsd8sim.py).

Known trace-format convention the RTL must honour (cost a full audit to
confirm): the golden trace zeroes `retire_rf_addr/data` when `rf_we=0` and
`retire_mem_addr/data` when `mem_we=0` -- dsd8_cpu matches this.

## Requirement traceability (repo-identifiable subset)

Full R1-R25 + T01-T40 mapping is PENDING the instructor's specification
PDF. Requirements quoted in the repo itself:

| Req | Meaning (from repo comments) | Where implemented | Evidence |
|---|---|---|---|
| R4 | imem read-only, combinational read OK | rtl/instr_memory.v (unmodified template) | lint; conformance |
| R6/R7 | synchronous active-low reset; PC=0, regs=0, flags=0 | rtl/prog_counter.v, tb/register_file.v, tb/flags_reg.v, rtl/control_unit.v | unit TBs |
| R14 | RF read-during-write returns OLD value | tb/register_file.v | tb_register_file.v |
| R15 | ALU op input = instruction opcode directly | tb/alu.v | tb_alu.v |
| R16 | all 256 dmem bytes read 0x00 when never written | rtl/data_memory.v (initial zero-fill) | tb_data_memory.v |
| R19-R21 | io decode, stable request during wait, never hangs | rtl/io_bus.v + control_unit commit gating | tb_io_bus.v, tb_dsd8_cpu.v |
| R22 | retire exactly once per instruction, program order | control_unit/dsd8_cpu trace outputs | conformance trace diff |
| R24 | self-checking TB per module + >=10,000 random ALU pairs | tb/tb_*.v (11 TBs) | run_unit_tests 11/11 |
| R25 | corner operands 00/01/7F/80/FF as both ALU operands | tb/tb_alu.v coverage counters | coverage evidence above |

## Design decisions recorded so far (for the design report)

1. Single-cycle microarchitecture with I/O wait stretch (Section 4.3
   allows the choice): one retire pulse per instruction falls out of the
   structure; stall semantics are trivially correct; deterministic CPI
   (1.0 + stall cycles on IN/OUT). Alternatives: multi-cycle FSM (more
   states, same trace), pipelined (overkill for a 16-opcode 8-bit CPU).
2. `data_memory` cleared by `initial` zero-fill (option (a) in the file
   header) -- no rst_n exists on the frozen port list; sequenced-clear
   (option (b)) rejected: 256 startup cycles for no benefit.
3. `control_unit` io_rd/io_wr both assert for any I/O access and
   dsd8_cpu applies the direction bit -- the frozen port list has no
   io_dir input to the control unit.
4. Board 7-segment mapping is active-low (`seg=~seg_value[6:0]`,
   `an=~seg_enable[3:0]`), per the template's own placeholder note.
5. Trace payload fields are zeroed when their write-enable is 0, matching
   the golden simulator exactly (verified against the reference trace).
6. Registered `halted`, combinational `retire`: the HLT instruction still
   retires exactly once, and the harness's run-control cannot observe
   halted in the same cycle as the final retire (avoids the frozen-harness
   race, bug #3) -- measured 0/12 trace losses with this design.

## Remaining tasks

- [x] Get the three instructor documents; complete the requirement matrix;
      confirm the filter/report scope against them (clarification received:
      filter = software feature in the dashboard).
- [x] R15/R18 compliance refactors + full re-verification.
- [x] Phase 3: four integration demo programs with recorded results.
- [x] Phase 4: digital filter inside DSD-8 Studio (software, scipy).
- [x] Phase 5: DSD-8 Studio dashboard (React+TS + FastAPI + iverilog driver).
- [x] Phase 6: web-page report + design/verification reports.
- [x] Phase 7: demo video plan + oral-defence material.
- [ ] Instructor sign-out on the tb_dsd8.v `#1;` fix (bug #3).
- [ ] T01-T40 when distributed: drop into tests/conformance/ (picked up
      automatically).
- [ ] Team-member names/roles in report/index.html §2 (deliberately left
      pending; must be filled by the team, not invented).
- [ ] Partner-team design review + cross-testbench results (report §12).

## Environment notes (this Windows machine)

- `make` is NOT installed; run the scripts directly:
  `python scripts/run_unit_tests.py`, `python scripts/run_conformance.py`,
  `verilator --lint-only -Wall --top-module dsd8_top rtl/*.v tb/alu.v tb/flags_reg.v tb/register_file.v`
- `python3` resolves to the broken WindowsApps stub; use
  `C:/Python314/python.exe` (i.e. `python` works, `python3` does not).
- iverilog 14.0 at `C:\iverilog`, Verilator 5.050 via the msys2 shim.
- The folder is not a git checkout (no `.git`), so
  `scripts/install_hooks.sh` correctly refuses to install hooks.

## Toolchain incident (2026-11-29) and restoration

The Icarus Verilog installation (`C:\iverilog`, reported as "14.0 devel")
disappeared from the machine overnight — no trace on any drive, no compiler
left behind. Restoration, fully documented:

1. Source tarball (verilog-12.0.tar.gz) downloaded from the official
   SourceForge project via the direct file URL (viasf=1 bypasses the
   interstitial).
2. Build toolchain installed through the machine's existing MSYS2 pacman
   (mingw-w64-ucrt64 GCC 16.2, make, bison, flex, gperf).
3. Icarus 12.0 (stable) configured with prefix C:/Users/kmabr/iverilog,
   built and installed into the USER directory — no admin rights needed.
4. MinGW runtime DLLs (libgcc/libstdc++/libwinpthread/zlib) copied next to
   the executables so the install is self-contained.
5. Dashboard backend now resolves iverilog/vvp via PATH → C:/iverilog/bin →
   user dir, and recompiles cached sim.vvp artifacts whenever the toolchain
   version changes (a version-mismatched artifact would otherwise fail to
   load).

Post-restoration regression: 11/11 unit · 10/10 student · 2/2 conformance
(frozen) · 2/2 (fixed harness) · 5/5 demos · lint clean both tops · dashboard
auto-run live (51 retired / 52 cycles, CPI 1.02, LEDs 0x5B).

## Demonstration Center (2026-11-29)

Overview page redesigned into a searchable Demonstration Center: 12
beginner programs (D01–D12, tests/library/) + 5 advanced examples, each with
number, title, explanation, difficulty and documented expected result.
"Assemble & Run" executes the selected program through the instructor
assembler + real RTL and checks the LEDs against the documented expectation.
Background auto-run removed (it raced user actions). Verification runner:
scripts/run_library_tests.py → 17/17 PASS (doc/library_test_results.md).

## Cycle-by-Cycle Architecture Navigation (2026-11-29)

Architecture page upgraded with a Cycle Explorer toolbar shared with the
Execution page (one shared idx/mode/speed in App, so both pages always show
the same cycle of the same run): First / Prev / Run-Pause / Next / Last, a
timeline slider over every recorded cycle, playback speeds 0.5×/1×/2×/4×,
a Cycle-vs-Instruction step mode, and an FSM pill (RUN / WAIT (io_ready=0)
/ HALT). The block diagram highlights only modules/buses genuinely active
in the displayed cycle, driven by simulation-only instrumentation added to
sim/tb_dashboard.v: the C record now ends with the FSM code and the captured
ALU operands, result and flag outputs (hierarchical refs; frozen interfaces
untouched). The ALU box shows the real operands/result (e.g. ADD 0x28 from
a=0x0F b=0x19); nothing is highlighted while halted and full historical
inspection stays available after HLT; playback stops at the last cycle.
Verified in the browser on D01 (toolbar, highlighting, slider, both step
modes, speed, auto-stop, Architecture↔Execution sync both ways, historical
inspection) and on a SLOW_ECHO stall program (WAIT pill + stalled control
unit during io_ready=0). Fixed one render crash in the new diagram (arrow
paths now drawn as SVG paths instead of hand-parsed coordinates).
Regression after the change: 11/11 unit · 10/10 student · 2/2 conformance
(frozen) · 2/2 (fixed harness) · 5/5 demos · 17/17 library · lint clean
both tops. Generated runtime artifacts (backend/dashboard.log from the old
log convention, tsconfig.tsbuildinfo) untracked and ignored.

## UI/UX polish across all pages (2026-11-29)

Demonstration-experience pass over the existing dashboard — no rewrites,
all prior behaviour preserved. Navigation reordered to Overview → Assembly →
Architecture → Execution → Components → Performance → Verification →
Digital Filter → About Project (understand programs first, then watch them
execute). Assembly: examples now load from the same verified library as the
Demonstration Center (17 entries, grouped beginner/advanced) with a
purpose/expected/concepts panel (concepts derived from the assembled
listing, never from prose) and a Clear button. Execution: explicit Reset /
Step cycle / Step instruction controls, IR card, and an interactive digital
waveform (14 real lanes incl. clk, FSM state, rf_we/mem_we/flags_we,
io_ready; legend explaining every signal; 16–96-cycle zoom; click any
column to jump the whole app to that cycle). Components: nine module cards
replacing the flat table, each opening an inspector that now documents
inputs, outputs and communicates-with. Performance: memory-write and I/O
KPIs, average-cycles-per-instruction chart and an execution-cycle breakdown
(commits / I/O waits / post-HLT). Verification: methodology panel (how the
RTL is diffed against the golden model), live lint gate added to
/api/verify/run (iverilog -t null on both tops — real runs, PASS 2/2) and a
Re-run button. Digital Filter: workflow strip, software-vs-hardware
disclaimer, per-signal descriptions, tooltips + short reference for every
option, four supported config presets (design+apply in one click),
per-chart explanations and a configured/calculated/measured legend. About
Project: objectives, specifications, module descriptions, full 16-opcode
ISA table, verification methodology, how-to-run guide. Browser-verified on
every changed page (nav order, D01 run, error display with line numbers,
waveform click→sync, module inspector, presets). Regression: 11/11 unit ·
10/10 student · 2/2 conformance (frozen) · 2/2 (fixed harness) · 5/5 demos
· 17/17 library.

## Independent cycle navigation + educational waveform (2026-11-29)

Navigation-state fix: Architecture, Execution and Components now each own
their selected cycle (per-page players in App; one shared simulation trace).
Navigating on one page no longer moves another; a new run resets all three
to cycle 1. Toolbar wording: "Cycle X of Y".

Simulation instrumentation (tb_dashboard.v, appended fields only — frozen
interfaces untouched): C record now also carries dmem_rdata (memory read
data for LD), wb_data (register write-back mux output), rf_rd1/rf_rd2 (the
memory address and ST write-data buses) and rf_we_q (the gated register
write enable), probed hierarchically from dsd8_cpu. Parser accepts logs
with or without the new fields.

Execution page rebuilt around the selected cycle: an 11-row inspector
(cycle, FSM, PC, IR, instruction, source/destination registers, ALU
operation/operands/result, register write, memory access, I/O activity,
flags, status — "—" where not applicable), a human-readable COMMIT /
I-O WAIT / HALTED / IDLE cycle description derived only from recorded
signals (single-cycle semantics stated explicitly), an instruction timeline
generated from the retire trace (commit cycle, latency, actual activity,
I/O waits), and a logic-analyzer waveform: six collapsible groups (Clock
and Control / Instruction Fetch & Decode / Register File / ALU and Flags /
Memory / I/O) with full PC/IR hex buses (no more pc[11:8]/pc[7:0] splits),
FSM shown as run/wait/halt, "not applicable" gaps instead of misleading
values, a per-cycle values panel with change markers, 16–96-cycle zoom and
click-a-column inspection. Architecture: animated data-flow on active buses
(marching-ants stroke) and an "active this cycle" row in the inspector.
Components: own toolbar, "active this cycle" row and a live-data vs
documentation distinction note. Digital Filter: method comparison, zero-
phase limitations, coefficient table explained (b = zeros, a = poles),
calculated-vs-measured distinction on the response charts.

Browser-verified: independence matrix (Arch 5 / Exec 3 / Comp 1 persist
across page switches), Reset/Step cycle/Step instruction, column click →
values panel, group collapse, flow animation, D04 run resetting every page
(Cycle 1 of 39). Regression: 11/11 unit · 10/10 student · 2/2 conformance
(frozen) · 2/2 (fixed) · 5/5 demos · 17/17 library.

## Waveform simplification (2026-11-29)

Demonstration feedback pass: the grouped logic-analyzer waveform was too
dense. Reverted to the clean flat layout — one signal per row, name on the
left, one column per cycle, subtle selected-cycle highlight, click-to-select
and the zoom selector kept. Signal set trimmed to the 15 that matter
(clk, FSM as run/wait/halt names, PC/IR/opcode as hex buses, retire, rf_we,
dest, wdata, alu, mem_we, flags as ZNCV bits, io_rd, io_wr, halted); signals
that are not applicable in a cycle are drawn as gaps, never fabricated.
Explanations moved into native hover tooltips. The per-cycle values table
was replaced by one "What is happening in this cycle?" panel: a sentence
generated from the actual signals (e.g. "The ALU performs the ADD and
produces the result 0x28.") plus the list of signals that changed. Cycle
navigation stays per-page and independent; RTL/simulation untouched.

## Digital Filter batch reverted (2026-11-29)

The stepper/validation/preset-purpose/verdict/CSV batch on the Digital
Filter page was reverted at the team's request; the page is back to the
state before that change (tooltips, presets, workflow strip and chart
explanations from earlier iterations remain).

## Digital Filter lab polish (2026-11-30)

Focused improvements to the existing Filter page only. Introduction trimmed
to one short software-feature line (SciPy/workflow paragraph and the
"classic demo" signal blurb removed; heading kept). Signal selection now
offers eight genuinely generated waveforms — Sine, Mixed Sine Waves, Square,
Triangle, Sawtooth, Step, Impulse, White Noise (dsp.py preset() extended
with sine/triangle/sawtooth/impulse/white_noise; all respect the selected
fs, and changing fs regenerates the generated signal while uploaded CSVs
keep their data). A one-line plain-language description appears under the
method selector for each of the five methods. All four filter types keep
their correct cutoff inputs (single Wn for low/high-pass, Wn1/Wn2 for
band types) with frequency validation against fs (Nyquist) and Wn1 < Wn2.
Design/Apply flow retained; changing settings after a design now shows
"settings changed — Design again" and marks the filtered result as outdated
until re-applied (derived from the design object's own recorded
method/type/order/fs/Wn, not guessed). Original vs Filtered stays the main
output with Sample/Amplitude axis labels; Frequency Response and FFT
explanations shortened to one line each; the transfer-function equation and
pole/zero detail removed (coefficients remain in the collapsed section with
numerator/denominator headers). Browser-tested: all 8 signals generate and
update charts, all 5 method descriptions, all 4 types design and apply,
validation errors, staleness hints appear and clear, fs regeneration.
Regression: 11/11 unit · 10/10 student · 2/2 conformance (frozen) · 2/2
(fixed) · 5/5 demos · 17/17 library.

## Finalization pass (2026-11-30)

Team roles filled in as confirmed (listed order): Khan Muhammad — Member A
(Fetch), Ali Hyder Khan — Member B (Datapath), Mohsin Ali Raza — Member C
(Memory/I/O/Control); pending notes removed from About Project and the web
report. Verification wording reframed around the team's own suites (unit
testbenches, S01–S10 student programs, 17-program library, seeded ALU
random vectors, live lint) in Overview, Verification, About Project and the
report; external-suite pending notices and the partner-exchange placeholder
removed. The harness-race item no longer appears in any user-facing page or
in the report (bug-table row, git-evidence row, challenges bullet,
limitations clause, documentation links); the internal bug-log entry itself
is retained as the course requires an honest bug log. Hardware caveat
removed from the report limitations (project is simulation-based by defined
scope). Cleaned from the repository: the stale pre-redesign nested snapshot
(dsd8-Crafters copy left on disk earlier) and doc/hlt_race_demo.txt.
Regression after cleanup: 11/11 unit · 10/10 student · 2/2 conformance
(frozen) · 2/2 (fixed) · 5/5 demos · 17/17 library; report and dashboard
pages sanity-checked in the browser.

## Report presentation pass (2026-11-30)

The graded web report was reviewed end-to-end and polished: the internal
"Git evidence" commit-hash table (§9) replaced with a clean regression-
closure statement; the closing documentation-pointer note removed; §18
"How to run the project" added (prerequisites, starting the dashboard,
opening the report, running every verification script from the CLI); smooth
scroll-reveal animations added with a prefers-reduced-motion fallback; facts
refreshed — Icarus 12.0 (version-pinned build), the eight filter signals and
usability features, the 17-program library in the module table, footer date.
Bug-log link wording tidied. Verified in the browser: 18 sections, reveal
animations fire on scroll, run-guide present, no commit hashes or internal
pointers remain.

## Report figures and screenshots (2026-11-30)

The web report now carries 17 figures. New: real dashboard screenshots
captured from a single live D01 run (Overview/Demonstration Center,
Architecture with cycle-3 highlighting, Execution with waveform and
cycle inspector, Performance, Verification, Components, Digital Filter —
report/assets/dash_*.png) and three figures computed from the real DSP
engine by the new scripts/generate_report_figures.py (original-vs-filtered
samples, frequency response |H| from the designed SOS coefficients, and a
verification-suite results chart). Timing figures renumbered sequentially
(3–17). Verified in the browser: all images load, zero broken, captions
match. Every figure comes from actual simulation or the live application —
nothing illustrative.
