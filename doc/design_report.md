# Design report — DSD-8 Processor

*Team: Circuit Crafters — Khan Muhammad · Ali Hyder Khan · Mohsin Ali Raza*
*Date: 2026-11-27*

*(Written against the completed implementation; every number quoted is a
measured result from the repository's own tools — see
`doc/progress_log.md` and `doc/bug_log_template.md` for the raw runs.)*

## 1. Microarchitecture

**Chosen: single-cycle with an I/O wait stretch.** Every instruction
commits in exactly one clock cycle; IN/OUT stretch for as many cycles as
the addressed peripheral holds `io_ready` low. (Section 4.3/R13 allows
single-cycle, multi-cycle or pipelined; the constraint is program-order
retirement with exactly one trace line per instruction — R22.)

Why this choice:

- **R22 falls out of the structure instead of being engineered.** One
  commit event per instruction means one `retire` pulse, in program
  order, by construction.
- **The I/O rules become almost trivially true.** During a stall,
  `pc_en/rf_we/mem_we/flags_we` are all gated by the same `commit`
  signal, while the bus request (`io_rd`/`io_wr` + `io_port` +
  `io_wdata`) is held stable for the entire wait (R19/R20). "No
  architectural state changes during a wait" is true because nothing
  else in the machine is enabled.
- **Deterministic timing that is easy to defend.** Every instruction is
  1 cycle; only IN/OUT add stall cycles. Measured on the real RTL:
  multiply demo = 51 retired in 52 cycles (CPI 1.02, the +1 is the
  halted cycle), bubble sort = 535 retired in 536 cycles (CPI 1.002).

The control unit is expressed as a **two-state machine**: `RUNNING`
(decoding + committing one instruction per cycle) and `HALTED` (entered
the cycle after HLT commits, left only by reset), with the I/O wait as a
per-instruction *stretch* inside RUNNING rather than a separate state.
This is functionally the tail of the spec's recommended multi-cycle FSM
(§6.1): the FETCH/DECODE/EXECUTE/WRITEBACK states of a multi-cycle
machine are collapsed into combinational paths inside one cycle, and the
MEM/IO state survives as the wait stretch. The control-signal table
(§6.2) is reproduced exactly as implemented in `rtl/control_unit.v`:

| Instr | rf_we | mem_we | io_rd | io_wr | flags_we | wb_sel | pc_load |
|---|---|---|---|---|---|---|---|
| NOP  | 0 | 0 | 0 | 0 | 0 | – | 0 |
| LDI  | 1 | 0 | 0 | 0 | 0 | 2 (imm8) | 0 |
| LD   | 1 | 0 | 0 | 0 | 0 | 1 (DMEM) | 0 |
| ST   | 0 | 1 | 0 | 0 | 0 | – | 0 |
| ADD..SHR | 1 | 0 | 0 | 0 | 1 | 0 (ALU) | 0 |
| CMP  | **0** | 0 | 0 | 0 | 1 | – | 0 |
| JMP  | 0 | 0 | 0 | 0 | 0 | – | 1 |
| Bcc  | 0 | 0 | 0 | 0 | 0 | – | taken |
| IN   | 1 | 0 | 1 | 0 | 0 | 3 (io) | 0 |
| OUT  | 0 | 0 | 0 | 1 | 0 | – | 0 |
| HLT  | 0 | 0 | 0 | 0 | 0 | – | 0 |

Known trade-off (named in §4.3 itself): the single-cycle machine has one
long combinational path (fetch → decode → register read → ALU →
write-back) and needs memories that respond combinationally. For a
512×16 ROM and 256×8 RAM this is well inside the 10 ns clock used in
simulation; on a real FPGA at 50 MHz+ it would still close timing
comfortably at this scale.

## 2. Control-signal table, as implemented

The table above **is** the implemented table (`control_unit.v`), and
`tb_control_unit.v` checks it direction-by-direction, including the two
rows the spec calls out as the ones that catch people: CMP asserts
`flags_we` with `rf_we = 0`, and ST asserts `mem_we` with `rf_we = 0`.

One deliberate deviation in *how* the frozen ports are used, not in
behaviour: the control unit's frozen port list has no `io_dir` input, so
it cannot distinguish IN from OUT. `io_rd` and `io_wr` therefore both
assert for any I/O access ("an access is requested"), and `dsd8_cpu`
applies the direction bit (`instr[8]`) when driving the bus and
suppresses the register write for OUT. The *effective* bus signals match
the §6.2 table exactly; the deviation is documented in
`control_unit.v`'s header and is invisible to the trace.

## 3. Module-by-module notes

- **prog_counter** — synchronous reset to 0x000; `pc <= pc_load ?
  branch_addr : pc+1` when `pc_en`; the 9-bit increment wraps naturally
  (0x1FF → 0x000) with no extra logic.
- **instr_memory** — unmodified template: combinational read, `$readmemh`
  image, `clk` tied off. Read-only by construction (R4).
- **instr_decoder** — nine unconditional bit slices; never inspects the
  opcode (the deliberate rd/cond, imm8/port and rs1/addr9 overlaps are
  extracted simultaneously). `tb_instr_decoder.v` pins every field of
  Appendix A's worked encodings, including the overlaps.
- **register_file** — 8×8, combinational reads, synchronous
  reset-to-zero and write. R14's old-value-on-same-cycle-read semantics
  come free from the standard structure (read sees pre-edge values);
  no write-through forwarding is added, because the reference does not
  have it.
- **alu** — R15-compliant: **one 9-bit adder** computes ADD
  (`a+b+0`) and SUB/CMP (`a+~b+1`); C is the 9th bit taken directly
  (so C=1 after CMP means *no borrow*, §2.3.1's trap), V from the sign
  relation of operands and result, SHL/SHR put bit 7/bit 0 into C,
  AND/OR/XOR clear C and V. Verified by 13.6k vectors including the
  five corner operands in both slots (R25 evidence in the verification
  report).
- **flags_reg** — updates only on `flags_we`, i.e. exactly the eight
  flag-setting opcodes 0x4–0xB; LDI/LD/ST/IN/OUT/JMP/Bcc/NOP/HLT leave
  all four flags untouched (R3).
- **data_memory** — combinational read, synchronous write, and R16's
  initial-zero guarantee implemented by an `initial` block that clears
  all 256 bytes at time 0 (decision 2 below).
- **io_bus** — board block 0x00–0x1F decoded locally (switches/buttons
  reads, latched LED and 7-segment registers, reserved reads 0x00 and
  discarded writes); everything ≥ 0x20 forwarded to the reference
  peripherals with `periph_ready` gating `io_ready` (R19–R21). Board
  ports never stall, so no port can hold the CPU forever.
- **dsd8_cpu** — integration only: R18 operand routing (read port 1 =
  rs1 always; port 2 = rs2 for R-type, rd for ST/OUT), the four-way
  write-back mux, direction gating for IN/OUT, and the trace outputs.
- **dsd8_top** — wires cpu + imem + io_bus for the board; peripheral
  side tied off (reads 0x00, never stalls); 7-segment outputs inverted
  for the board's active-low segments.

## 4. Design-decision record

| # | Decision | Alternative(s) considered | Why this one |
|---|----------|----------------------------|----------------|
| 1 | Single-cycle + I/O wait stretch | Multi-cycle FSM (§6.1's recommendation); pipelined | R22 retirement is structural, not engineered; stall semantics trivially correct; deterministic CPI (measured 1.002–1.14 incl. halt cycle). Multi-cycle adds states without changing the trace; pipelining is expressly post-conformance territory. |
| 2 | `data_memory` cleared by `initial` zero-fill | (b) 256 sequenced clear-writes by the control unit before the first fetch | The frozen port list has no `rst_n`, so "clear by reset" needs a surrogate. Option (b) costs 256 startup cycles and FSM complexity for zero trace benefit; T09-style reads of never-written locations return 0x00 either way. Works in every simulator and on FPGA block RAM. |
| 3 | `retire` combinational in the commit cycle; `halted` registered | Registered `retire` (the placeholder's `output reg` style suggested it) | Measured on the real harness: a registered retire loses the final HLT trace line deterministically by cycle parity (the harness's `$fclose` races the trace writer; 12/12 losses for one sample, 0/12 for another, 32/136 across 17 programs). Combinational retire made all 45 validation programs byte-identical. A one-line `#1` harness fix was also identified and offered to the instructor (bug log #3 — the file is frozen). |
| 4 | Trace payload fields zeroed when their enable is 0 | Carry the raw register/memory values into every trace line | R23 requires fields 5, 6, 8, 9 to be zero whenever the write-enable is 0; the golden traces do exactly that (e.g. the CMP line of B.1 is `0 0 00 0 00 00`). Matching the reference byte-for-byte is worth more than extra debug visibility. |
| 5 | ADD/SUB share one 9-bit adder (R15) | Two separate adders (permitted with justification) | §2.3.1 defines SUB as `a + ~b + 1` on the *same* adder; one adder with a muxed operand and a carry-in bit is smaller and makes the carry convention impossible to get different for the two operations. Verified by the ALU suite after the refactor. |
| 6 | Register read port 1 = rs1 always; port 2 = rs2/rd (R18) | The functionally-equivalent swapped mapping used in a first draft | §6.3 prescribes the routing and calls it the most common wiring mistake in the project. Matching the letter of R18 removes a defence-time argument; behaviour re-verified end-to-end after the change. |
| 7 | Control unit signals "an I/O access" on both io_rd/io_wr; direction applied in dsd8_cpu | Adding an internal non-frozen side channel | The frozen port list has no io_dir into the control unit; re-deriving direction from the opcode alone is impossible (IN and OUT share opcode 0xE). Gating in the CPU keeps the frozen interface intact and the effective bus table identical to §6.2. |
| 8 | Board 7-segment mapping active-low (`seg=~seg_value[6:0]`, `an=~seg_enable[3:0]`) | Pass-through (active-high) | The template's own placeholder documented the board as active-low; conformance never touches dsd8_top, so this is a bring-up choice recorded for the demo. |

## 5. What this project cost us (§3.6's question)

Bubble sort (Appendix B.3, reproduced exactly — DMEM sorts to
`1 2 3 4 5 7 8 9`) is the clearest bill:

- **R7 permanently occupied by the constant 1** for the whole program:
  every loop increment, every address step and the output tail all
  `ADD Rx, Rx, R7`.
- **`MOV` is not free**: it assembles to `OR R3, R2, R2`, costing a
  full instruction slot and a read port each time an index needs copying.
- **No add-immediate** meant the self-loading data preamble paid
  3 instructions per byte (LDI value, ADD pointer, ST) — 25 of the 535
  retired instructions just to place the 8 unsorted bytes, because an
  assembler cannot preload DMEM through the frozen interface.
- The one instruction we would add: **`ADDI rd, rs1, imm4`** in the
  unused bits[2:0] of Format R. It would have removed roughly a third
  of the sort's overhead (pointer arithmetic and the i+1 computation)
  and freed R7, at the cost of one more write-back source (the ALU's
  b-operand mux) — touching `alu`/`control_unit` only, nothing frozen.

Multiply (B.1) needed no tricks beyond the documented idiom; popcount
(B.2) leaned on SHR-into-C, which is exactly the flag discipline the
spec designed the ISA around.
