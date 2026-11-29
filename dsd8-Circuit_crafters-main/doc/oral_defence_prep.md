# Oral defence preparation — individual study material

*Written so that every claim is something you can re-derive from the code in
front of the examiner. The spec's published sample questions (§9.4) are
answered explicitly at the end. Read this alongside the RTL; nothing here is
memorisation material.*

## 0. The 30-second frame (say this first)

"The DSD-8 is a frozen 8-bit Harvard ISA. Our implementation is a
**single-cycle core with an I/O wait stretch**: one instruction commits per
clock, IN/OUT stretch while `io_ready` is low. Instructions retire in program
order with exactly one trace line each — which is how it's graded — and both
golden samples reproduce byte-identical traces. The design is lint-clean and
backed by 11 self-checking unit testbenches plus a 13.6-thousand-vector ALU
suite with printed coverage."

## 1. How a signal moves through the machine (learn this path)

Take `ADD R3, R1, R2` (word `0x4650`) at PC = 0x004:

1. **prog_counter** drives `pc = 0x004` onto `imem_addr`.
2. **instr_memory** returns `0x4650` combinationally → `imem_data`.
3. **instr_decoder** slices, unconditionally: `opcode=4`, `rd=3`, `rs1=1`,
   `rs2=2`, `imm8=0x50`, `addr9=0x050`, `cond=3`, `port=0x50`, `io_dir=0`
   (the overlaps are all real bits — the decoder never looks at the opcode).
4. **control_unit** (combinational) sees opcode 0x4 → `rf_we=1`, `flags_we=1`,
   `wb_sel=0` (ALU), `pc_en=1`, `pc_load=0`, `retire=1`; I/O lines stay low.
5. **register_file** reads per R18: port 1 = rs1 → R1's value; port 2 = rs2 →
   R2's value. Both are combinational, so the ALU consumes them this cycle.
6. **alu**: ADD → `{carry,result} = a + b + 0` through the **one 9-bit adder**
   (R15). Say the flag rules out loud: Z = (result==0), N = result[7],
   C = 9th bit, V = same-sign operands gave other-sign result.
7. **flags_reg** loads `{Z,N,C,V}` at the clock edge (flags_we=1).
8. **wb mux** selects path 0 (ALU result) → register_file `wd`;
   `we = rf_we` → at the edge, R3 ← result.
9. **prog_counter** increments (pc_en=1, pc_load=0) → next fetch.
10. **dsd8_cpu** exposes the trace: `retire=1`, `retire_pc=0x004`,
    `retire_ir=0x4650`, `retire_rf_we=1`, `retire_rf_addr=3`,
    `retire_rf_data=<result>`, `retire_mem_we=0` (so mem fields are **zero** —
    R23), `retire_flags` = the *new* ALU flags (the flags register updates on
    the same edge, so we mux the live ALU outputs into the trace).

Re-derive, don't recite: if asked about any other opcode, walk the same path
and change only the control word (§6.2 table) and the write-back source.

## 2. Per-module one-liners you must be able to expand

- **prog_counter**: `pc <= pc_load ? branch_addr : pc+1` when `pc_en`;
  9-bit wrap is natural overflow (0x1FF→0x000); hold = pc_en 0 (that's HLT
  and the I/O stall).
- **instr_memory**: 512×16, `$readmemh`, combinational read, never written
  by any instruction (R4).
- **instr_decoder**: nine independent slices; *the control unit decides what
  is meaningful*, which is why fixed formats are worth having.
- **register_file**: combinational reads + synchronous write → a write and a
  read of the same register in one cycle return the **old** value (R14) —
  this falls out of non-blocking assignment; we deliberately did NOT add
  forwarding because the reference doesn't have it.
- **alu**: one 9-bit adder (R15); SUB is `a + ~b + 1`; **C=1 after CMP means
  no borrow** (Ra ≥ Rb unsigned) — the §2.3.1 trap; SHR is *logical* (0 into
  bit 7, C = old bit 0).
- **flags_reg**: updates only when `flags_we` — exactly the eight ALU
  opcodes; LD/LDI leave flags alone, so `LD` then `BEQ` tests the *old*
  flags (the spec's deliberate decision).
- **data_memory**: no rst_n on the frozen port list → cleared by an
  `initial` block (256×0x00) so never-written locations read 0x00 (R16,
  test T09 territory).
- **control_unit**: the §6.2 table as combinational logic + registered
  `halted`; branches evaluate `cond` against current flags and never modify
  them (R17); CMP's `rf_we=0` and ST's `rf_we=0` are the two rows that catch
  people.
- **io_bus**: board block 0x00–0x1F decoded locally, ≥0x20 forwarded;
  `io_ready` = peripheral ready for forwarded ports, always 1 for board
  ports → **nothing can stall forever** (R21); unmapped reads 0x00, writes
  discarded.
- **dsd8_cpu**: integration + R18 routing + direction gating (the control
  unit signals "an access" on both io_rd/io_wr; dsd8_cpu applies instr[8] and
  suppresses the register write for OUT) + trace outputs.
- **dsd8_top**: board wiring only; conformance never touches it.

## 3. Verification story (be ready to run anything live)

- **Methodology = trace comparison (§8.1)**: same program on the RTL and on
  `dsd8sim.py`; the first differing line names the broken instruction.
- **Pipeline proof**: the harness itself was validated first (a reference
  model produced 45/45 identical traces), so a conformance FAIL means the
  CPU, not the plumbing. This mattered: the audit had already caught a
  silent harness failure mode (-P overrides dropped by Icarus 14.0).
- **Unit TBs**: 11/11; expectations computed independently; ALU = 12,136
  vectors, xorshift32 seed fixed for reproducibility; corner coverage
  *printed* (R25), e.g. 0x80 occurred 74× as operand a and 70× as operand b.
- **Conformance**: 2/2 byte-identical + 4/4 demos (multiply/popcount/sort/
  UART) reproducing Appendix B's documented results.
- **Lint**: `verilator --lint-only -Wall` clean for both tops — no inferred
  latches (every `always @(*)` assigns all outputs on every path).

## 4. The filter (if asked about the additional feature)

"The Tunable Digital Filter is a **software** feature inside our DSD-8
Studio dashboard — scipy SOS IIR designs (butter/cheby/ellip/bessel),
four response types, tunable order/cutoff/fs, CSV or generated signals,
with measured attenuation from FFT peaks (e.g. 3.01 dB exactly at the 40 Hz
cutoff of a 4th-order Butterworth). It shares nothing with the CPU: no
frozen interface is touched and no filter RTL exists." Then pivot: "We kept
it separate deliberately — the graded processor's correctness evidence must
not blend with an extension."

## 5. The published sample questions, answered (§9.4)

1. **"Point to the logic that produces flags_we."**
   `control_unit.v`, combinational block: `flags_we = is_alu` where
   `is_alu = opcode >= 4 && opcode <= 0xB`. Walk: instruction word →
   instr_decoder opcode slice → control_unit range check → flags_reg
   update at the edge. Exactly eight instructions; everything else holds.
2. **"What happens if io_ready goes low for two hundred cycles?"**
   `io_wait = is_io && !io_ready` → `commit = running && !io_wait` →
   pc_en/rf_we/mem_we/flags_we all 0, retire 0; only io_rd/io_wr + port +
   wdata stay high and stable (R19/R20). The instruction simply takes
   200+1 cycles; the trace gets one line, whenever it finishes. tb_dsd8_cpu
   measured this with SLOW_ECHO (0–7 cycle pseudo-random waits).
3. **"Why does CMP not write a register?"**
   §6.2: CMP's row is rf_we=0, flags_we=1. In code: `rf_we = is_ldi ||
   is_ld || (is_alu && !is_cmp) || is_io` with `is_cmp = (opcode==0xB)` —
   and the trace zeroes rf_addr/rf_data (R23), so CMP's line shows
   `0 0 00`. The failure mode if rf_we were high: R[rd] silently corrupts
   several instructions later.
4. **"Your trace showed the right value one instruction late. How did you
   find that, and what was it?"**
   True story from our bug log: retire outputs are sampled by the harness
   in the commit cycle, so a registered retire shifts every line by one
   and loses the HLT line by cycle parity. We characterised it with a
   reference model (12/12 losses for one sample), fixed our side by making
   retire combinational in the commit cycle, and escalated the harness
   `#1` fix since the file is frozen. The general lesson: trace-vs-golden
   diffs localise the *instruction*; waveform/delta reasoning localises the
   *edge*.
5. **"I want to add an ADDI instruction — what would break?"**
   Nothing frozen if we reuse Format R's reserved bits[2:0] as a 3-bit
   immediate: `alu` (b-operand mux needs an imm path), `control_unit`
   (new opcode branch: rf_we=1, wb_sel=0), `dsd8_cpu` (wb mux input), the
   assembler (encoding + `ADDI rd, rs1, imm3`), and the trace (nothing —
   payload rules already generalise). Branch logic, memory, I/O, PC: all
   untouched. The frozen port lists stay frozen because ADDI fits inside
   the existing datapath.
6. **"Show me the coverage bin that proves you tested signed overflow, and
   tell me what it does NOT prove."**
   `tb_alu.v` prints per-corner counters; the directed vectors include
   0x7F+0x01 (V=1) and 0xFF+0x01 (V=0) plus the 0x80 corner in both slots.
   It does **not** prove: exhaustiveness (8-bit × 8-bit × 8 ops = 131,072
   ADD/SUB cases vs 12,136 sampled), interaction with stalls/branches (unit
   level is stateless), or that the *trace formatting* of flags is right —
   that is covered separately by the trace-diff testbenches and conformance.

## 6. Questions you should be ready to ask/expect beyond the list

- Why single-cycle when §6.1 recommends multi-cycle? (R13 allows any; our
  choice makes R22 structural; measured CPI 1.002; the FSM tail survives as
  the I/O wait.)
- Why is `halted` registered but `retire` combinational? (HLT must still
  retire exactly once — R22; registering halt a cycle later cannot be seen
  in the trace, and it avoids the harness's $fclose race.)
- Where exactly does the golden trace disagree with a real board? (Timer
  port 0x30: the reference sim never advances its timer; I/O is functional,
  not cycle-accurate — documented, avoided in graded programs.)
- What is your CPI and where does the 0.002 come from? (536 cycles / 535
  retired: the single extra cycle is the post-HLT frozen cycle — nothing to
  do with execution.)
