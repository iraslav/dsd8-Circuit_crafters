# EXPLANATION.md — How the DSD-8 Processor Project Works, Explained Properly

> This document explains **how everything actually works** — the processor, its
> verification, the dashboard and the digital filter — in plain language, with real
> measured numbers from our own simulation runs. Read it top to bottom and you will
> understand the whole project. (Its companion, `WORKDONE.md`, records *what was done*;
> this file explains *how it works*.)

---

## Table of contents

1. [The big picture — what a CPU actually does](#1-the-big-picture)
2. [The instruction set — the words the CPU understands](#2-the-instruction-set)
3. [How an instruction is encoded](#3-how-an-instruction-is-encoded)
4. [The datapath, module by module](#4-the-datapath-module-by-module)
5. [A full worked example — one ADD, signal by signal](#5-a-full-worked-example)
6. [Flags and branches — how decisions are made](#6-flags-and-branches)
7. [Memory — ST and LD](#7-memory-st-and-ld)
8. [Input / output and the wait stretch](#8-io-and-the-wait-stretch)
9. [Reset and HLT](#9-reset-and-hlt)
10. [How we prove it is correct — the golden model](#10-how-we-prove-it-is-correct)
11. [The verification layers](#11-the-verification-layers)
12. [The trace format, field by field](#12-the-trace-format)
13. [The dashboard — what happens when you press Run](#13-the-dashboard)
14. [The digital filter — filtering explained simply](#14-the-digital-filter)
15. [Performance — why CPI ≈ 1](#15-performance)
16. [FAQ — questions an examiner will ask](#16-faq)

---

## 1. The big picture

A CPU is a machine that repeats one rhythm forever:

**read an instruction → figure out what it means → do it → move to the next one.**

The DSD-8 is a deliberately small CPU so that a student can understand *every wire* of it:

| Resource | Size | Meaning |
|---|---|---|
| Registers | 8 × 8-bit (R0–R7) | tiny storage slots the CPU works on directly |
| Instruction memory | 512 × 16-bit | the program, loaded from a hex file |
| Data memory | 256 × 8-bit | the workspace where results are stored |
| I/O ports | 256 | doors to switches, LEDs, 7-segment display, UART |
| Flags | Z N C V | four 1-bit answers about the last arithmetic result |

It is a **Harvard** architecture: instructions and data live in *separate* memories with
separate buses, so the CPU can read an instruction and access data in the same cycle
without the two fighting over one memory.

The decisive design choice: the DSD-8 is **single-cycle**. Every instruction completes —
fetch, decode, execute, write-back — inside **one clock cycle**. Our measured CPI
(cycles per instruction) is 1.002–1.20 depending on the program; the only extra cycles
come from the I/O wait stretch (section 8) and one observation cycle after HLT.

Everything is written in Verilog HDL and simulated with Icarus Verilog. Nothing on the
dashboard or in the report is a drawing of what *should* happen — it is a recording of
what *did* happen in the simulation.

---

## 2. The instruction set

Sixteen opcodes, and every one is genuinely implemented:

| Op | Instruction | What it does in one sentence | Sets flags? |
|---|---|---|---|
| 0x0 | `NOP` | do nothing for one cycle | no |
| 0x1 | `LDI R2, 0x55` | load an 8-bit constant into a register | no |
| 0x2 | `LD R4, [R3]` | read a byte from data memory | no |
| 0x3 | `ST [R3], R2` | write a byte into data memory | no |
| 0x4 | `ADD R3, R1, R2` | R3 ← R1 + R2 | **yes** |
| 0x5 | `SUB R3, R1, R2` | R3 ← R1 − R2 | **yes** |
| 0x6 | `AND R3, R1, R2` | bitwise AND | **yes** |
| 0x7 | `OR R3, R1, R2` | bitwise OR | **yes** |
| 0x8 | `XOR R3, R1, R2` | bitwise XOR | **yes** |
| 0x9 | `SHL R3, R1` | shift left through the carry flag | **yes** |
| 0xA | `SHR R3, R1` | shift right through the carry flag | **yes** |
| 0xB | `CMP R1, R2` | compare (subtract, but throw the result away, keep the flags) | **yes** |
| 0xC | `JMP 0x120` | jump to an address unconditionally | no |
| 0xD | `BEQ / BNE / BCS / BCC / BMI / BPL / BVS / BVC` | jump only if the chosen flag condition holds | no |
| 0xE | `IN R5, 0x40` / `OUT 0x02, R3` | read/write an I/O port (may wait for the peripheral) | no |
| 0xF | `HLT` | stop the machine — the trace stays inspectable | no |

**Two traps the specification sets (and we handled):**

1. **Only those eight ALU opcodes update the flags.** `LDI`, `LD`, branches — nothing
   else may touch Z N C V. Many teams get this wrong and their branch programs break.
2. **C = 1 after SUB/CMP means *no borrow*** — the opposite of what most people expect.
   The spec defines subtraction as `a + ~b + 1` (two's-complement addition), and the
   carry-out of that addition is 1 exactly when `b ≤ a`, i.e. when the subtraction did
   *not* need to borrow. So after `CMP R1, R2`, **C=1 means R1 ≥ R2**.

---

## 3. How an instruction is encoded

Every instruction is one 16-bit word. The decoder slices it into fields **unconditionally**
— it never inspects the opcode first (requirement §6.3). The fields overlap between
formats on purpose; the control unit decides which fields matter for the current opcode.

```
15    12   11    9   8     6   5     3   2         0
┌─────────┬───────┬───────┬───────┬─────────────┐
│ opcode  │  rd   │  rs1  │  rs2  │  imm8/addr9 │
└─────────┴───────┴───────┴───────┴─────────────┘
```

For `IO` (0xE) bit 8 changes meaning: `io_dir = 0` → IN, `io_dir = 1` → OUT, and the low
8 bits are the port number. For `JMP`/`Bcc` bits 8..0 form the 9-bit target address.

A real example from our demo program D01 — `ADD R3, R1, R2` encodes as `0x4650`:

```
0100 | 011 | 001 | 010 | 0000
 op=4  rd=3  rs1=1  rs2=2   (unused)
```

- opcode 4 → ADD
- destination rd = R3
- source registers rs1 = R1, rs2 = R2

And `LDI R1, 15` encodes as `0x120F`: opcode 1, rd = 1, and the immediate 0x0F = 15
occupying the low 8 bits.

The assembler that produces these words is the **instructor's own** `tools/dsd8asm.py` —
we never wrote our own assembler, so our machine code is guaranteed format-compatible
with the graded pipeline.

---

## 4. The datapath, module by module

Nine modules, each in its own file under `rtl/`, each with its own self-checking
testbench under `tests/unit/`.

### 4.1 `prog_counter` — the Program Counter (PC)
- 9 bits (addresses 0x000–0x1FF), wraps to 0x000 after 0x1FF.
- Three behaviours, chosen by two control signals:
  - `pc_en = 1` → increment (normal flow),
  - `pc_load = 1` → load a branch target instead,
  - both 0 → freeze (during an I/O wait or after HLT).
- **Reset puts PC = 0** (requirement R6): the first fetch after reset is always address 0.

### 4.2 `instr_memory` — program ROM
- 512 × 16 bits, loaded with `$readmemh` from the assembled hex image.
- **Combinational read**: the word at the PC appears in the same cycle — no waiting.
  (Requirement R4.)

### 4.3 `instr_decoder` — the field slicer
- Pure wiring: takes the 16-bit word and outputs opcode, rd, rs1, rs2, imm8, addr9,
  cond, port, io_dir — all at once, all the time.
- Because it inspects nothing, it can never "choose wrong fields" — the control unit
  below decides which decoded fields actually drive the machine this cycle.

### 4.4 `register_file` — the CPU's working memory
- Eight 8-bit registers, two combinational read ports (the ALU can read two operands in
  the same cycle) and one synchronous write port.
- **R14 rule**: if you read and write the same register in the same cycle, the read
  returns the **old** value. Our testbench proves this exact behaviour.
- **R18 rule (the "write it on a card" asymmetry)**: read port 1 is *always* rs1; read
  port 2 carries rs2 for R-type instructions but rd for ST/OUT data. The wiring is
  fixed, not multiplexed per opcode.

### 4.5 `alu` — the calculator
- 8-bit result, built around **one shared 9-bit adder** (R15):
  - ADD: `a + b + 0`
  - SUB/CMP: `a + ~b + 1` (two's complement — same adder, no second adder anywhere)
- Logic ops (AND/OR/XOR) and shifts use the same ALU block; shifts pass bits through
  the carry flag (SHL pushes the old C into bit 0, etc.).
- It also computes the four flag values combinationally; the **flags register** only
  latches them when `flags_we` is high.

### 4.6 `flags_reg` — Z N C V
- Four flip-flops. Written **only** when `flags_we` is high, which the control unit
  asserts only for opcodes 0x4–0xB (R3). Loads, branches and I/O leave the flags alone.

### 4.7 `control_unit` — the decision maker
- Converts the opcode into the **control word**: pc_en, pc_load, rf_we, mem_we, io_rd,
  io_wr, flags_we, wb_sel.
- Implements the branch decision: compares the instruction's condition code against the
  current flags; on a taken branch it asserts `pc_load`.
- Implements the **I/O wait stretch**: when an IN/OUT is in flight and `io_ready` is low,
  every control signal freezes (nothing else in the machine moves) until the peripheral
  answers (R19).
- Asserts `retire` for exactly one cycle when an instruction commits — this is the
  heartbeat of the whole verification story.

### 4.8 `data_memory` — the workspace
- 256 × 8, **zero-filled at time 0** (R16) — a program can read before writing and get
  0x00 instead of X (undefined). Combinational read, synchronous write on `mem_we`.

### 4.9 `io_bus` — the doorway
- Decodes the port address: ports 0x00–0x1F are on-board (switches, buttons, LEDs,
  7-segment); ports 0x20+ go to the reference peripherals (UART, timer, SLOW_ECHO).
- Collects `io_ready` from whichever peripheral owns the port and forwards it to the
  control unit. Unmapped ports answer with 0x00 and ready=1 — a typo in a program can
  never hang the machine (R21).

### 4.10 The write-back mux
One last multiplexer picks what enters the register file this cycle (control signal
`wb_sel`): the ALU result, the data-memory read, the LDI immediate, or the I/O read data.

---

## 5. A full worked example — one ADD, signal by signal

This is **cycle 3 of demo program D01**, with the real measured values from our
simulation (the dashboard shows exactly these numbers on its Architecture page):

The program:
```
LDI  R1, 15      ; R1 = 0x0F
LDI  R2, 25      ; R2 = 0x19
ADD  R3, R1, R2  ; R3 = 15 + 25 = 40 = 0x28   ← cycle 3
OUT  0x02, R3    ; LEDs show 0x28
HLT
```

What happens inside cycle 3, step by step:

| Stage | Signal | Value | Meaning |
|---|---|---|---|
| Fetch | `pc` | `0x002` | the PC points at the ADD instruction |
| Fetch | `imem_data` (IR) | `0x4650` | the word 0x4650 comes out of ROM combinationally |
| Decode | fields | op=4, rd=3, rs1=1, rs2=2 | sliced from the word — "ADD R3, R1, R2" |
| Read | `a`, `b` | `0x0F`, `0x19` | the register file delivers R1 and R2 combinationally |
| Execute | ALU result | `0x28` | 0x0F + 0x19 = 0x28 (15 + 25 = 40) |
| Execute | `Z N C V` | `0 0 0 0` | 40 is non-zero, positive, no carry-out, no overflow |
| Write back | `rf_we`, `wb_data` | `1`, `0x28` | R3 ← 0x28 at the rising clock edge |
| Commit | `retire` | `1` | the instruction is architecturally done — exactly one pulse |
| Next | `pc` | `0x003` | PC increments; cycle 4 fetches `OUT 0x02, R3` |

One clock cycle, start to finish. The dashboard's Architecture page highlights the
modules that carried data this cycle (PC → IMEM → decoder → register file → ALU) and
shows the ALU box as `0x28 (a=0F b=19)` — the captured real values, not a drawing.

---

## 6. Flags and branches

Branches are how a program makes decisions, and they are where flag discipline matters.

The report's timing program contains this measured sequence (cycles 6–8):

```
cycle 6:  CMP  R4, R2    ; R4 == R2
cycle 7:  BEQ  skip      ; taken — PC jumps
cycle 8:  IN   R6, 0x00  ; first instruction after the jump
```

- **Cycle 6 — CMP**: the ALU computes R4 − R2 but `wb_sel` selects nothing (`rf_we = 0`)
  — CMP writes no register. The measured flags are `Z N C V = 1010`:
  Z=1 (the operands were equal), N=0, C=1 (no borrow — consistent with equality), V=0.
- **Cycle 7 — BEQ taken**: the control unit sees cond=BEQ and Z=1 → asserts `pc_load`.
  PC goes 0x006 → 0x008. The instruction in between (an `LDI 0xEE` we placed there as
  bait) is **never fetched** — it produces no trace line at all. This is exactly what
  the golden model does, so the traces match.
- **Cycle 8**: execution continues at the branch target. Note the flags are still 1010 —
  branches never modify flags (§3.3).

The same mechanism gives all eight branches: BEQ (Z=1), BNE (Z=0), BCS (C=1),
BCC (C=0), BMI (N=1), BPL (N=0), BVS (V=1), BVC (V=0).

**The overflow example that examiners love** (measured in cycle 2 of the timing run):
`ADD R2, R1, R1` with R1 = 0x55 → result 0xAA, flags `Z N C V = 0101`.
Signed interpretation: 85 + 85 = 170, which does not fit in a signed 8-bit range → **V=1**.
Unsigned interpretation: no carry out of bit 8 → **C=0**. Two different answers from the
same addition, exactly as §2.3.2 defines — and both flags are measured, not assumed.

---

## 7. Memory — ST and LD

Measured cycles 4–5 of the timing program:

- **Cycle 4 — `ST [R3], R2`**: the address comes from R1/R3 via read port 1 (R18 rule),
  the data from read port 2 (the rd field — the asymmetry the spec warns about).
  `mem_we = 1` for exactly one cycle and `DMEM[0x10] ← 0xAA` lands at the clock edge.
  `rf_we = 0` — stores write memory, not registers.
- **Cycle 5 — `LD R4, [R3]`**: the read is **combinational** — the value 0xAA stored the
  cycle before comes straight back out, `wb_sel = DMEM`, and R4 ← 0xAA. Loads do not
  touch the flags (still 1010).

Data memory is zero-filled at reset (R16): a program that reads an address it never
wrote gets 0x00, never an undefined X that would poison every later computation.

---

## 8. I/O and the wait stretch

The I/O handshake is the one place the DSD-8 deliberately takes extra cycles — because
real hardware peripherals are slower than the CPU.

The protocol (R19–R21): when an IN/OUT instruction is in flight, the CPU presents the
port address and (for OUT) the write data, **holds them perfectly stable**, and simply
waits until the peripheral raises `io_ready`. Nothing else moves: the PC freezes, no
register changes, no second request is issued. When ready returns high, the instruction
commits and retires exactly once.

Measured from the timing program (Figure 9 in the report):

| Cycles | Instruction | What happened |
|---|---|---|
| 8 | `IN R6, 0x00` | board port — always ready, commits in one cycle |
| 9–10 | `IN R7, 0x40` | SLOW_ECHO held io_ready low for **1 wait cycle** |
| 11–14 | `OUT 0x40, R1` | SLOW_ECHO stalled **3 wait cycles** (its delay varies 0–7) |
| 15 | `HLT` | machine halts; no architectural change happened during any wait |

`SLOW_ECHO` is the instructor's deliberately slow peripheral — it exists to prove the
CPU's patience is correct. Our `tb_dsd8_cpu` testbench counts the wait cycles per access
and the trace still matches the golden model, because the golden model is cycle-agnostic:
it records *what* executed, not *how long it took*.

This is also the only source of CPI > 1 in our measurements.

---

## 9. Reset and HLT

**Reset (R6/R7)**: held ≥ 2 synchronous cycles. PC = 0, all registers = 0, flags = 0,
and all 256 DMEM bytes = 0 (the zero-fill is an *initial* fill — never re-cleared mid-run).
After reset, the first fetch is address 0x000 — so program behaviour is reproducible to
the cycle.

**HLT (0xF)**: the control unit stops issuing enables; the machine freezes. The
dashboard records one extra observation cycle after HLT (that is the "+1" in bubble
sort's 536 cycles for 535 instructions). Crucially, **history stays inspectable**: you
can navigate back through every recorded cycle after the program has halted — nothing
is cleared.

---

## 10. How we prove it is correct — the golden model

The single most important idea in the project:

**The same program runs twice.** Once on our RTL (Verilog, Icarus Verilog) and once on
the instructor's golden reference simulator (`tools/dsd8sim.py`, Python). Both produce a
text file with one line per retired instruction. The two files are then **diffed**.

- If the diff is empty → the CPU is behaviourally identical to the reference. PASS.
- If the diff is non-empty → the first differing line names the exact instruction and
  cycle where our machine diverged. Debugging stops being guesswork.

This works because the trace is a complete behavioural contract: every instruction
retired, in order, with every architectural effect (register writes, memory writes,
flags). If two machines produce the same trace for every program we throw at them, they
are the same machine as far as the ISA is concerned.

And the method itself was validated before we trusted it: before writing RTL, we drove
the harness with the golden model's own output and got 45/45 byte-identical traces.
*Verify the verifier first.*

---

## 11. The verification layers

Five independent layers, each catching what the others cannot:

1. **Unit testbenches (11/11)** — one per module, self-checking (each prints exactly one
   verdict line: PASS or FAIL with an error count). Expectations are written from the
   spec, not from the RTL — a bug cannot agree with itself. Highlights: the register-file
   TB proves the R14 old-value rule; the decoder TB checks the deliberate field overlaps;
   the control-unit TB walks the whole §6.2 control table per opcode.
2. **Conformance (2/2)** — the instructor's frozen harness + golden diff, the graded
   criterion. Only the two Appendix B samples were distributed; they pass byte-identically.
3. **Student suite (10/10)** — ten programs we wrote ourselves with documented expected
   results (S01–S10). Writing tests is a skill separate from writing RTL — and indeed the
   suite caught two bugs *in its own first version* (a register reused too early; a
   miscounted expectation), which is exactly what testing is for.
4. **Constrained-random ALU (12,136 vectors)** — seeded and reproducible; corner operands
   (0x00, 0x01, 0x7F, 0x80, 0xFF) appear in both operand slots. Random testing reaches
   corners hand-written tests forget.
5. **Lint (0 warnings)** — Verilator `--lint-only -Wall` on both required simulation tops.
   Lint found bug #5 (undriven trace outputs) *before* any simulation ran.

Then five integration demos where the RTL's visible outputs (LEDs, 7-segment, DMEM,
UART) are compared against the golden model, plus the 17-program demonstration library
used by the dashboard's Demonstration Center.

**Why so many layers?** Each layer's blind spot is covered by another: unit TBs are
cycle-accurate but narrow; the golden diff is broad but behavioural; random vectors are
broad but shallow; lint is shallow but instant. Together they close the net.

---

## 12. The trace format

One line per retired instruction, ten fields:

```
seq  pc    ir    rf_we rf_addr rf_data mem_we mem_addr mem_data flags
1    000   120F  1     1       0F      0      00       00       0000
2    001   1419  1     2       19      0      00       00       0000
3    002   4650  1     3       28      0      00       00       0000
```

- **seq** — instruction number, in program order.
- **pc / ir** — where it was fetched and what the word was.
- **rf_we / rf_addr / rf_data** — register write: enable, destination, value. All three
  are zero when the enable is zero (R23) — a load shows `0 0 00`, never stale data.
- **mem_we / mem_addr / mem_data** — memory write, same zeroing rule.
- **flags** — the four flags **after** the instruction (so the line is a complete
  statement of the machine's architectural state once the instruction has committed).

The dashboard's instrumented harness emits richer per-cycle records on top of this
(`C`/`G`/`R`/`W`/`S`/`D`/`U`/`X` records — every control signal, the I/O bus, the ALU's
captured operands and result, register snapshots). The parser accepts logs with or
without the extended fields.

---

## 13. The dashboard

**DSD-8 Studio** exists so that the machine can be *demonstrated*, not just asserted.

When you press **Assemble & Run**:

1. The browser sends your assembly source to the backend.
2. The backend assembles it with the **instructor's assembler** (`dsd8asm.py`) — with
   full error diagnostics (line numbers and reasons) if the code is wrong.
3. It writes the hex image, compiles `rtl/*.v` + the instrumented harness with Icarus
   Verilog (cached per program; recompiled when the toolchain version changes), and runs
   `vvp` — a real simulation.
4. It parses the trace records into JSON and also runs the golden model on the same image.
5. The React frontend renders: the Demonstration Center result, the Architecture diagram,
   the Execution waveform, the Components inspector, the Performance numbers.

Key design decisions:

- **One simulation per run, three views.** Architecture, Execution and Components all
  read the same trace; each page keeps its *own* selected cycle so navigating on one
  page never moves another (a deliberate fix after users found shared navigation
  confusing). A new run resets all pages to cycle 1.
- **The highlighting is honest.** A block lights up only when a real control signal says
  it is working this cycle (`pc_en`, `rf_we`, `mem_we`, `flags_we`, `io_rd/io_wr`,
  opcode-is-ALU…). While halted, nothing is highlighted.
- **The waveform is real.** Fifteen signals sampled every cycle, drawn one column per
  clock; hover a signal name for its meaning; click a column to jump the whole app to
  that cycle; a gap (—) means the signal is not applicable in that cycle — never a
  fabricated value.
- **Verification is live.** The Verification page's "Re-run all suites" button executes
  the actual test scripts again and parses their verdicts — nothing is a stored flag.

---

## 14. The digital filter

An additional feature, explicitly **software** (SciPy inside the dashboard) and strictly
separate from the graded processor: no filter RTL exists and no frozen interface was
touched. It demonstrates the DSP half of the course.

**What filtering is, in one paragraph.** A signal is a list of numbers sampled at a fixed
rate `fs`. Any signal can be seen as a sum of sine waves of different frequencies. A
filter keeps some frequencies and removes others: a **low-pass** keeps the slow parts and
blocks the fast ones (noise reduction), a **high-pass** removes slow drift, a **band-pass**
keeps one frequency range (isolating a tone), a **band-stop** removes one range.

**What we built:**

- Eight generated test signals (sine, mixed sines 5/40/120 Hz, square, triangle,
  sawtooth, step, impulse, white noise) plus CSV upload.
- Five IIR design methods (Butterworth, Chebyshev I/II, elliptic, Bessel) in
  second-order-section (SOS) form — numerically robust; coefficients shown as
  numerator (b, the zeros) and denominator (a, the poles).
- Four filter types, order 1–10, cutoff(s) in Hz validated against the Nyquist limit
  (fs/2), optional zero-phase filtering (forward+backward, no delay — only valid for
  recorded signals, not real-time streams).
- Measured results, not claims: RMS in/out, per-frequency attenuation from a real FFT of
  the actual output, processing time. The frequency-response chart is *calculated* from
  the coefficients; the FFT chart is *measured* from the filtered samples — the report
  keeps that distinction explicit.

**Worked example** (the report's Figure 3/4): the sine-mix signal (5 + 40 + 120 Hz)
through a Butterworth low-pass, order 4, Wn = 40 Hz, fs = 1 kHz: the 5 Hz tone passes
almost untouched (0 dB), the 40 Hz tone sits at the −3 dB cutoff, and the 120 Hz tone is
attenuated ≈ 40 dB. That is the textbook Butterworth shape, produced by this project's
own engine.

---

## 15. Performance

| Program | Retired | Cycles | CPI |
|---|---|---|---|
| Bubble sort | 535 | 536 | **1.002** |
| Multiply (loop) | 51 | 52 | 1.02 |
| Popcount + 7-seg | 47 | 48 | 1.04 |
| UART hello | 7 | 8 | 1.14 |
| Simple add | 5 | 6 | 1.20 |

Reading the table: a single-cycle core has no cycles to hide — the +1 on every program
is the single post-HLT observation cycle, and short programs weigh it more (5/6 = 1.20).
Bubble sort at 1.002 is the honest headline: 535 instructions, 536 cycles, one extra
cycle in total. The only other stretch is the deliberate I/O wait on SLOW_ECHO.

If the project continued: an ADDI immediate-operand instruction would remove the pointer
arithmetic overhead (bubble sort spent 25 of 535 instructions just placing data), a
pipelined version would come only after conformance was re-proven, and registered memory
reads would be the first micro-architectural lever.

---

## 16. FAQ

**Why is the PC 9 bits?** 512 instruction words need 9 address bits (0x000–0x1FF). It
wraps to 0 after 0x1FF.

**Why zero-fill the data memory?** Without it, reading an unwritten address returns
X (undefined) in simulation, and X poisons every later computation. Zero-fill makes
behaviour deterministic (R16).

**Why does read-during-write return the old value?** That is the specification (R14) —
and it mirrors real register files: the write lands on the clock edge, so a read in the
same cycle sees the pre-edge value. Our testbench proves it.

**Why is C=1 "no borrow" after SUB/CMP?** The spec computes subtraction as `a + ~b + 1`.
The 9-bit carry-out is 1 exactly when `a ≥ b`, i.e. no borrow was needed. It falls out
of the shared-adder design (R15) — no separate subtractor exists.

**Why does the dashboard sometimes show fewer than 4 stages per instruction?** Because
the DSD-8 is single-cycle: all four stages happen inside one committed cycle. The
dashboard's "what is happening" panel states that explicitly rather than inventing
FETCH/DECODE/EXECUTE phases that do not exist in this RTL.

**Why re-run the simulator on every dashboard request instead of caching?** So that what
you see is always a fresh, real execution of the current RTL and program — the dashboard
is a measurement instrument, not a replay.

**What happens after HLT?** The machine freezes; the recorded history remains fully
navigable. One extra observation cycle is recorded before the trace ends (this is the
"+1" in every CPI measurement).

**Where do the report's figures come from?** From scripts over real data:
`scripts/generate_timing_figures.py` (timing diagrams from an actual trace),
`scripts/generate_report_figures.py` (filter charts from the real DSP engine,
verification chart from the measured suite results), plus live screenshots of the
running dashboard.

---

*End of EXPLANATION.md. Companion documents: `WORKDONE.md` (what was done), `report/index.html`
(the graded report), `doc/design_report.md` and `doc/verification_report.md` (deep dives).*
