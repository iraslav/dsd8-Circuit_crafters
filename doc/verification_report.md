# Verification report — DSD-8 Processor

*Team: Circuit Crafters — Khan Muhammad · Ali Hyder Khan · Mohsin Ali Raza*
*Date: 2026-11-27*

*(All commands and raw outputs are recorded in `doc/progress_log.md`;
every claim below was re-run on 2026-11-27 with iverilog 14.0,
Verilator 5.050 and Python 3.14 on Windows.)*

## 1. Test plan

The order of attack followed the spec's recommendation (§8.4): **trace
format first, then NOP/register-writeback, then branches, then
everything else** — but with a twist our audit forced: before any RTL
was written, the *verification pipeline itself* was verified, because
three of its components were broken on this toolchain (bug log #1–#3):

1. **Pipeline check (Phase 0).** The assembler and golden simulator
   were confirmed against Appendix B: multiply → R3 = 91, LEDs 0x5B,
   51 retired; popcount → R2 = 6, 44 retired — both exact. The frozen
   harness was then proven capable of producing a byte-identical trace
   by driving it with a throwaway behavioural CPU model: 45/45 programs
   matched (2 samples, a branch matrix over all 8 conditions in both
   polarities, handshake/memory/flags programs, 40 random programs
   covering every opcode). Two harness defects were found and handled
   here (silent `-P` override loss; the HLT `$fclose` race — bug #3).
2. **Unit level.** One self-checking testbench per module (R24), each
   computing expectations independently of the DUT (the ALU reference
   is a third, independent statement of §2.3 alongside `dsd8sim.py`).
3. **Integration.** `tb_dsd8_cpu.v` diffs the CPU's retire trace
   against an embedded golden trace produced by `dsd8sim.py` for a
   program exercising flags, taken/not-taken branches, ST/LD, LED and
   7-segment writes, and both SLOW_ECHO directions.
4. **Conformance.** The two verified Appendix B samples through the
   frozen harness (`scripts/run_conformance.py`), byte-diffed.
5. **Demonstrations.** Four Phase-3 demo programs, each diffed the same
   way with board-visible results.

## 2. Unit testbench coverage

Final run: **11 / 11 testbenches PASS** (`scripts/run_unit_tests.py`).

| Module | Testbench | Covers | Deliberately not covered |
|---|---|---|---|
| prog_counter | tb_prog_counter.v | reset to 0x000, increment, hold (HLT/stall), load, 9-bit wrap at 0x1FF, load-vs-hold priority | none known |
| instr_memory | (template, unmodified) | combinational read; covered indirectly by every integration run | image-loading of arbitrary 512-word files |
| instr_decoder | tb_instr_decoder.v | every Appendix A worked encoding + all-ones sweep; the rd/cond, imm8/port, rs1/addr9 overlaps | reserved-bit non-zero behaviour (R10: undefined, never presented) |
| register_file | tb_register_file.v | post-reset zeros (all 8), write/read-back, **R14 old-value read-during-write**, both ports independent, R0 ordinary, we=0 no-write | none known |
| alu | tb_alu.v | 8 opcodes; directed corners 0x00/0x01/0x7F/0x80/0xFF in **both** operand slots; 12,000 constrained-random pairs (R24); per-corner coverage counters (R25) | multi-cycle timing (purely combinational DUT) |
| flags_reg | tb_flags_reg.v | reset 0000, update only on flags_we, hold otherwise, each bit | none known |
| data_memory | tb_data_memory.v | R16 initial zeros (sweep), combinational read, edge-timed writes, neighbour isolation, overwrite | none known |
| control_unit | tb_control_unit.v | §6.2 control table per opcode; all 8 branch conditions taken **and** not-taken; I/O wait stretch (request held, no commit, no state change); HLT retires once then freezes everything; reset idle | waveform-level timing (single-cycle) |
| io_bus | tb_io_bus.v | board read/write decode incl. reserved ports; peripheral forwarding (port/data/rd/wr/ready); stall propagation and release; idle ready=1; reset clears outputs | real UART byte stream (reference RX never has data — documented model limitation) |
| dsd8_cpu | tb_dsd8_cpu.v | 14-line golden-trace diff (flags, branches, memory, LED/seg writes, UART); SLOW_ECHO stall counted ≥1 cycle in both directions; halted; dmem content | the full 40-program suite (conformance's job) |
| dsd8_top | tb_dsd8_top.v | board wiring: LEDs from OUT 0x02; seg/an active-low mapping; switches via IN 0x00; halted; retire count | synthesis/timing |

Coverage gaps are carried into the closure argument (§5).

## 3. ALU random test and coverage evidence (R24/R25)

`tb/tb_alu.v`, deterministic xorshift32 seed `0x1ACE55D5` (reproducible
run), 136 directed + 12,000 random vectors:

```
COVERAGE: corner 00 as a-operand: 62 times, as b-operand: 58 times
COVERAGE: corner 01 as a-operand: 105 times, as b-operand: 115 times
COVERAGE: corner 7f as a-operand: 71 times, as b-operand: 63 times
COVERAGE: corner 80 as a-operand: 74 times, as b-operand: 70 times
COVERAGE: corner ff as a-operand: 56 times, as b-operand: 78 times
VECTORS: 136 directed + 12000 random = 12136 total
TESTBENCH: PASS
```

All five corner operands occurred as **both** operands, reported as
counters rather than asserted (R25). Zero mismatches across 12,136
checks of result, Z, N, C and V — including the borrow convention
(C=1 after SUB/CMP means no borrow) and signed-overflow corners
(0x7F+0x01 sets V, 0xFF+0x01 does not).

## 4. Conformance results

`scripts/run_conformance.py` (frozen harness, golden traces from
`dsd8sim.py`):

```
sample01_multiply   PASS   (51 instructions, byte-identical trace)
sample02_popcount   PASS   (44 instructions, byte-identical trace)
2 / 2 passed        [exit 0]
```

Supplementary end-to-end evidence at the same standard (all diffs
byte-identical): `scripts/run_demo.py` → **4 / 4** demos, with the
documented Appendix B results reproduced exactly — multiply: R3=91,
LEDs 0x5B; popcount: count 6 on LEDs and 7-segment; bubble sort:
DMEM[0..7] = `1 2 3 4 5 7 8 9`, min on LEDs, max on the 7-segment,
sorted array on UART; UART demo transmits "Hi!". Historical failures
and their root causes are in the bug log (§6); none remain open in the
RTL. **The official T01–T40 suite has not been distributed**; the
conformance infrastructure is proven ready to take it unmodified (the
runner picks up any dropped-in `.asm` files automatically).

Measured performance from the same runs: CPI 1.02 (multiply), 1.002
(bubble sort), 1.14 (UART demo, incl. halt cycle); per-opcode average
1.0 cycles for every opcode exercised; I/O stalls only on SLOW_ECHO
accesses, exactly as designed.

## 5. Closure argument

What is **not** verified, and why the remaining risk is acceptable:

- **T01–T40.** Not available to us. The two verified samples plus four
  demo programs cover every opcode, every branch condition in both
  polarities, R16's zero-memory read, both I/O directions and the
  handshake — the same behaviours the published test-group descriptions
  target. The runner takes the real suite without modification.
- **UART receive (B.4/T40 polling echo).** The supplied reference model
  never has a byte waiting (documented in `sim/peripherals.v`), so the
  RX path cannot be exercised against golden expectations. We verified
  the TX path and the status-register read path instead. Risk accepted:
  the CPU-side IN/OUT mechanics are identical for RX and TX; only the
  peripheral differs, and it is supplied, not ours.
- **Timer port 0x30.** The golden simulator never advances its timer
  (functional I/O model), so any program reading TIMER_COUNT would
  diverge from the golden trace by design. Graded programs therefore
  avoid 0x30; the divergence is a property of the reference model, not
  the RTL (measured and documented).
- **FPGA/board hardware.** All results are simulation. `dsd8_top` is
  lint-clean and wiring-tested (`tb_dsd8_top.v`) but has never been on
  physical hardware; active-low 7-segment polarity is recorded as a
  bring-up risk.
- **Synthesis and timing.** Verilator `-Wall` lint is clean for both
  tops (no inferred latches — every `always @(*)` assigns all outputs
  on every path), but no synthesis run or static timing analysis was
  performed; the 10 ns clock in simulation is not a timing closure
  claim.
- **Pipelining.** Explicitly out of scope per §4.3 (post-conformance
  only); hazards were never designed for.

## 5b. Student-authored assembly regression suite

Ten programs written by the team (`tests/student/S01–S10`, runner
`scripts/run_student_tests.py`, generated table
`doc/student_test_results.md`): ALU add boundaries, SUB/CMP borrow
convention, R0-writable + MOV/NOT, PC/branch control, data-memory edge
cases, shifts and popcount, I/O independence, the SLOW_ECHO handshake,
HLT semantics, and a 6×7 integration multiply. Every test carries an ID,
purpose, input conditions, expected behaviour and actual result, must
produce LEDs = 0xA5 (its internal checks all passing), and must be
trace-identical to the golden model. **10/10 PASS.** Two authoring bugs in
the team's own first version (a register-reuse mistake and a miscount) were
caught by the suite itself and are logged honestly (#17, #18).

## 6. Bug log summary

`doc/bug_log_template.md` holds **13 entries** (plus 2 spec-compliance
refactors found by re-reading the specification, R15/R18). The
found-by pattern, honestly recorded:

- **unit test (9 bugs)** — every one of my own bring-up and testbench
  authoring mistakes (a hand-decoded vector, OUT instructions encoded
  as IN, `$sformat` misuse, a reset-sequencing mistake, a literal wider
  than its width silently truncating). Each cost **minutes**; the suite
  pinpointed the first wrong line every time.
- **review (4 template bugs)** — a testbench that does not compile, a
  conformance runner whose parameter overrides are silently ignored on
  Icarus 14.0, a pristine-repo lint failure, and the frozen harness's
  HLT trace race (validated with a reference model: 12/12 losses for
  one program, 32/136 across 17). These cost **hours** and would have
  cost days of misdirected debugging had they surfaced later as
  "mysterious conformance failures" — exactly the pattern the bug-log
  exercise is designed to expose.
- **integration (0)** — by the time the CPU came together, the module
  TBs and the pre-validated harness left nothing for integration to
  find; the one integration omission (`retire_pc`/`retire_ir` left
  undriven) was caught by lint before any test ran.
