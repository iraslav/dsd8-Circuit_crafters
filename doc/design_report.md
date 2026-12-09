# DSD-8 Processor Design Report

## 1. Scope and implementation status

This report describes the baseline implementation in `rtl/`. The DSD-8
instruction encodings, architectural state, module names, and frozen module
ports follow the DSD-8 Processor Project Specification, Sections 2-7. The
implementation uses a multi-cycle control unit and has no pipeline hazards.

The local `T01`-`T40` programs are authored from the specification's published
test descriptions. They are a regression suite, not a copy of the instructor's
confidential suite and not evidence that the official tests have been passed.

## 2. Microarchitecture

### 2.1 Datapath

The datapath follows the Section 4.1 block diagram:

1. The 9-bit program counter addresses the combinational 512 x 16 instruction
   memory.
2. The decoder continuously extracts all instruction fields. It does not
   interpret the opcode; overlapping fields are intentional.
3. The register file supplies two combinational read values. The control glue
   selects `rd` as read-port 2 for `ST` and `OUT`, and `rs2` for R-format
   operations.
4. The ALU receives the instruction opcode directly. Its result and flags feed
   the write-back mux and flags register.
5. The data memory has combinational reads and synchronous writes. Its address
   and store data come from register-file read ports 1 and 2.
6. The write-back mux selects ALU result, data-memory result, `imm8`, or I/O
   read data. Register writes occur on the instruction's commit edge.
7. The I/O bus decodes board ports and forwards UART, timer, and SLOW_ECHO ports.

There is no separate instruction register: the FSM holds the PC on the
instruction through fetch and execute, so `imem_data` and `pc` remain the
current instruction and its address until commit.

### 2.2 FSM and retirement

The control unit has three states:

| State | Behavior |
|---|---|
| `FETCH` | All write and request enables are low. PC holds. Advance to `EXECUTE`. |
| `EXECUTE` | Decode the current instruction and assert the enables for its commit. If an I/O request is not ready, remain here without architectural updates. |
| `HALT` | Assert `halted`; keep PC and architectural state unchanged; never retire again. |

The transition is `FETCH -> EXECUTE -> FETCH` for ordinary instructions.
`EXECUTE -> HALT` occurs for HLT. For IN and OUT with `io_ready=0`, EXECUTE
holds until a rising edge observes ready high.

`retire` is combinationally asserted in the EXECUTE commit cycle. At that
cycle's rising edge, the register file, flags, memory, or PC performs the
instruction's architectural update, while the supplied trace harness samples
the current instruction and write-back values. `retire_flags` bypasses the ALU
flags during a flag-setting instruction so the trace reports the new flags,
not the old flags register contents. The fields for disabled register and
memory writes are explicitly zeroed.

HLT retires in EXECUTE; the FSM enters HALT at that edge. PC does not advance
for HLT. No architectural enable or retirement is asserted after that edge.

### 2.3 Control table

The table gives control outputs during the EXECUTE commit cycle. `pc_en` is
asserted for every retiring instruction other than HLT; `pc_load` selects the
branch target instead of incrementing PC.

| Instruction(s) | `rf_we` | `mem_we` | I/O request | `flags_we` | `wb_sel` | `pc_load` |
|---|---:|---:|---|---:|---|---|
| NOP | 0 | 0 | none | 0 | don't care | 0 |
| LDI | 1 | 0 | none | 0 | `imm8` | 0 |
| LD | 1 | 0 | none | 0 | DMEM | 0 |
| ST | 0 | 1 | none | 0 | don't care | 0 |
| ADD, SUB, AND, OR, XOR, SHL, SHR | 1 | 0 | none | 1 | ALU | 0 |
| CMP | 0 | 0 | none | 1 | don't care | 0 |
| JMP | 0 | 0 | none | 0 | don't care | 1 |
| Bcc | 0 | 0 | none | 0 | don't care | condition result |
| IN | 1 | 0 | read | 0 | I/O data | 0 |
| OUT | 0 | 0 | write | 0 | don't care | 0 |
| HLT | 0 | 0 | none | 0 | don't care | 0; PC holds |

The control unit's I/O outputs are opcode-qualified and the CPU qualifies
them with the direction bit, because the frozen control-unit interface has no
`io_dir` input. The CPU likewise suppresses register writeback for OUT.

## 3. Module notes

- **`prog_counter`**: synchronous active-low reset; increments with 9-bit wrap
  or loads the absolute branch address when enabled.
- **`instr_memory`**: combinational ROM loaded using `$readmemh`. Programs
  should terminate with HLT and keep branch targets in the image; words beyond
  the loaded image are not initialized by the ROM.
- **`instr_decoder`**: direct bit slices for all fields, including overlaps.
- **`register_file`**: eight resettable bytes, two combinational reads, one
  synchronous write. No write-through bypass is added.
- **`alu`**: one 9-bit arithmetic path implements addition and two's-complement
  subtraction. SUB/CMP carry is the no-borrow carry-out. Logical operations
  clear C and V; shifts use the shifted-out bit for C.
- **`flags_reg`**: reset to `{Z,N,C,V}=0000`; updates only under `flags_we`.
- **`data_memory`**: initializes all 256 bytes to zero in an `initial` block,
  because the frozen interface has no reset pin. This is appropriate for the
  simulator and requires confirming that a target FPGA supports memory
  initialization.
- **`control_unit`**: synchronous state register with combinational next-state
  and output logic. Architectural enables are only asserted for commit.
- **`io_bus`**: returns switches/buttons, latches LEDs and seven-segment
  registers, and routes the standard peripheral ports. Unmapped reads return
  zero; unmapped writes complete and are discarded.
- **`dsd8_cpu`**: connects the modules, routes operands, selects writeback,
  qualifies I/O direction, and shapes trace fields.
- **`dsd8_top`**: connects the core, ROM, board I/O, timer and a local
  SLOW_ECHO-style responder, with a multiplexed four-digit display. Its frozen
  board port list has no physical UART pins; UART receive/transmit behavior is
  exercised in simulation.

## 4. Design-decision record

| # | Decision | Alternative considered | Rationale |
|---|---|---|---|
| 1 | Use a two-phase FETCH/EXECUTE loop plus HALT. | Add separate decode, memory, and writeback states. | Combinational instruction and data reads allow simple commit in EXECUTE; I/O waits in the same state. This keeps the FSM small while respecting frozen interfaces. |
| 2 | Keep PC on the current instruction until commit. | Increment during fetch and add an instruction-address register. | No IR-load/PC-hold interface needs to be added; current PC and combinational ROM data remain valid for trace fields. |
| 3 | Clear DMEM through simulation/FPGA initialization. | Spend 256 cycles clearing via normal memory ports. | The interface has no reset and initialization gives immediate zero-valued reads. FPGA portability is the trade-off to document and verify. |
| 4 | Bypass ALU flags into the retire trace on flag-writing commits. | Delay retirement by a cycle and register every trace field. | This reports post-instruction flags while keeping all trace fields aligned to the same instruction. |
| 5 | Hold IN/OUT requests in EXECUTE until ready. | Complete I/O immediately or add a separate wait state. | Holding the PC and decoded instruction naturally keeps port/data stable and blocks all architectural writes during a stall. |
| 6 | Use ALU result for CMP internally but disable its register write. | Add a separate comparator. | CMP shares subtraction and flag semantics with SUB; only `rf_we` differs. |
| 7 | Use deterministic free-running counter state for SLOW_ECHO delay. | Simulator random-number system tasks. | The model is reproducible across runs and Verilog implementations while exercising multi-cycle stalls. |
| 8 | Keep the local regression tests generated from readable assembly cases. | Hard-code expected traces. | The provided assembler and reference simulator produce repeatable expected traces; this keeps each test inspectable and easy to modify. The reference model is still a shared assumption, not an independent proof. |

## 5. Instruction-set trade-offs

The absence of immediate arithmetic means a constant must first be loaded into
a register before ADD/SUB; loops often reserve a register for one. There is no
dedicated MOV, so copying a register uses `OR rd, rs, rs` and also updates
flags. The lack of calls and a stack means routines cannot preserve arbitrary
register state automatically; integration programs use fixed register
assignments and inline control flow.

## 6. Known architectural/test limitations

- A conditional branch whose target is its own address cannot be taken once
  and then escape using only DSD-8 state: branch execution does not modify
  flags or registers. T26 therefore tests a self-targeting condition that is
  not taken and falls through.
- The authored T40 preloads three UART receive bytes. It checks status polling,
  RX consumption, TX writes, and readback through SLOW_ECHO, but it does not
  model a timed external serial line.
- The local 40-program suite implements the published behavior checklist; it
  is not the missing instructor-provided test/golden-trace package.
