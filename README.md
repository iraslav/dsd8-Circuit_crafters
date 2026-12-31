# DSD-8 Processor

### An 8-bit multi-cycle processor with a memory-mapped SPI master

**Digital System Design · Circuit Crafters**

**Team:** Ali Hyder Khan · Khan Muhammad · Mohsin Ali Raza

**Video Presentation link:** [Watch the Video](https://drive.google.com/file/d/1UvamaYV9jrt6qF0lh_eKvfHXEpBqTDwd/view?usp=sharing)

**Project report webpage:** [View the project report](https://kmabro.github.io/DSD8-Circuit-Crafters-Report/)

DSD-8 is an eight-bit processor built from modular Verilog RTL. It has a
separate instruction ROM and data RAM, a three-state control FSM, an
assembler/reference simulator, self-checking testbenches, and a browser
dashboard that runs the actual RTL with Icarus Verilog.

The required hardware extension is a full-duplex SPI Mode 0 master connected
to the processor's existing memory-mapped I/O bus. Software controls it using
ordinary DSD-8 `IN` and `OUT` instructions; the original baseline
`dsd8_top` interface remains unchanged.

## Abstract

This report explains the DSD-8 baseline processor and its memory-mapped
SPI Mode 0 extension through one concrete transaction: the CPU writes
`0xA6` to the SPI transmit register and later reads the simulated reply
`0x5A`. The simulated SPI reply is configurable; screenshots use 0x5A, while
the dashboard default and reply-check demo use 0x3C. The processor architecture
and a short addition program establish
how instructions are fetched, decoded, executed, and retired. The SPI
hardware diagram then follows the request from the CPU through the I/O bus,
divider and shift registers, to the serial pins and back to the CPU. The
final sections describe implementation assumptions, verification evidence,
cycle counts, and design limitations.

**Keywords:** DSD-8, multi-cycle processor, Verilog RTL, memory-mapped I/O,
SPI Mode 0, cycle-level verification.

## Results at a glance

| Check or feature | Result |
| --- | --- |
| Discovered local RTL bench files | **13 / 13 passed** |
| Local reference-model conformance programs | **45 / 45 passed** |
| Dashboard unit tests | **12 / 12 passed** |
| Verilator lint | **Clean on baseline and SPI-enabled top levels** |
| Addition demonstration | **10 cycles · 5 retired instructions · `R2 = 0x0C`** |
| SPI demonstration | **Mode 0 · 8-bit · MSB first · simulated reply observed** |
| Yosys generic RTL synthesis | **Completed for `dsd8_top` and `dsd8_spi_top`; generic cell statistics only** |

The 45 assembly programs are locally authored tests based on the published
specification. They are not the instructor's original or official test suite.

## Contents

- [Abstract](#abstract)
1. [Introduction and objectives](#1-introduction-and-objectives)
2. [Team and task delegation](#2-team-and-task-delegation)
3. [Implementation schedule](#3-implementation-schedule)
4. [Tools used](#4-tools-used)
5. [System design requirements](#5-system-design-requirements)
6. [Additional hardware: SPI master](#6-additional-hardware-spi-master)
7. [Development process](#7-development-process)
8. [Module-by-module implementation](#8-module-by-module-implementation)
9. [Instruction execution and timing](#9-instruction-execution-and-timing)
10. [Reported bugs and resolutions](#10-reported-bugs-and-resolutions)
11. [Testbench design strategy](#11-testbench-design-strategy)
12. [Results on our testbenches](#12-results-on-our-testbenches)
13. [Independent verification and FPGA integration](#13-independent-verification-and-fpga-integration)
14. [Performance and cycle accounting](#14-performance-and-cycle-accounting)
15. [Key takeaways and team reflections](#15-key-takeaways-and-team-reflections)
16. [Dashboard, screenshots and demonstrations](#16-dashboard-screenshots-and-demonstrations)
17. [Getting started](#17-getting-started)
18. [Repository layout](#18-repository-layout)
19. [References and remaining deliverables](#19-references-and-remaining-deliverables)

## 1. Introduction and objectives

A useful way to understand this design is to follow a byte from software to
hardware and back. The CPU executes `OUT 0x52, R0` with `R0 = 0xA6`; the I/O
bus selects the SPI peripheral; the master shifts the byte onto MOSI while
sampling a simulated `0x5A` response on MISO; software polls status and reads
the result from `0x53`. Each stage depends on the baseline PC, decoder,
register file, control FSM, and I/O ready handshake working together.

The addition example in Section 9 introduces the core datapath and its
fetch/execute cycle. The SPI exchange in Section 6 extends that processor-
to-I/O story to serial pins. Figures are referenced where their signals and
blocks are discussed; captions distinguish implemented hardware, conceptual
timing, and captured simulation evidence.

The course specification defines the instruction set and frozen module
interfaces. The implementation uses an eight-bit datapath and a multi-cycle
FSM. The additional SPI controller attaches at the I/O boundary rather than
adding new processor opcodes.

### Baseline and add-on boundary

The baseline is the processor itself: PC and instruction fetch, instruction
decoding, register file, ALU and flags, data memory, control FSM, I/O bus,
timer/display peripherals and the original `dsd8_top` board-facing interface.
The baseline is self-contained even when the SPI wrapper is not enabled.

The SPI add-on is an optional memory-mapped peripheral in `spi_master.v`.
It is selected by `SPI_ENABLE` and integrated by `dsd8_spi_top`; it adds serial
pins but does not add an instruction or change the baseline register/instruction
interface. The dashboard supplies MISO behavior with a simulated slave, not
with a complete RTL slave or physical external device.

This separation matters when interpreting verification: the baseline RTL and
SPI wrapper are both linted and tested, while only the local simulation
environment demonstrates a frame. Yosys generic synthesis is a structural
check and is not a board implementation or timing result.

### Project objectives

- Implement the processor modules while retaining the specified interfaces.
- Connect the program counter, instruction path, datapath, memories, control,
  and I/O into a working processor system.
- Provide an assembler and reference simulator for DSD-8 assembly programs.
- Check behavior with self-checking testbenches and trace-based regressions.
- Add and verify a memory-mapped SPI master without changing the baseline
  processor wrapper.
- Make the design observable through a dashboard, execution traces, and
  VCD-derived waveforms.
- Explain the design decisions, measured results, and remaining limitations.

### System architecture diagram

Figure 1 maps the baseline hardware path: the PC addresses instruction
memory; the decoder exposes instruction fields; the register file supplies
operands; the ALU and flags support computation and branches; and the
write-back path updates architectural state. Data RAM and the I/O bus are
separate paths. Figures 4a and 4b introduce the SPI protocol and then expand
the optional SPI peripheral connected to that I/O bus. This is a functional
architecture view, not a synthesized netlist.

![DSD-8 processor architecture showing the CPU datapath, I/O bus, board I/O, and SPI master](report/images/dashboard-architecture.png)

*Figure 1 — DSD-8 baseline architecture and memory-mapped I/O. Solid blue
arrows show instruction/data/address flow, dashed purple arrows show
control, and teal arrows show I/O routing. The data-memory address and store
data come directly from register-file read ports, not from the ALU. Figure 4b
shows the SPI block behind the I/O-bus boundary in this overview.*

### Component interaction

The modules form a single synchronous architectural cycle rather than a
pipelined datapath:

1. The program counter addresses `instr_memory`, whose combinational read
   returns the 16-bit instruction word.
2. `instr_decoder` separates the opcode and operand/address slices. It does
   not decide the complete meaning of the instruction; that responsibility
   is shared by `control_unit`, `alu`, memory and I/O logic.
3. `register_file` supplies two operand values and, where relevant, a base
   address or store value. For load/store instructions the address comes
   from a register read, not from the ALU.
4. `alu` operates on register/immediate operands and produces an 8-bit
   result. Arithmetic, logic and shift instructions may also produce flag
   inputs for `flags_reg`.
5. `control_unit` translates opcode and flags into PC enable/load, register
   writeback, memory write, I/O request and retirement enables. It holds the
   current instruction while I/O is not ready.
6. `writeback` selection routes an ALU result, memory read, I/O read or
   immediate as appropriate to the register file.
7. `io_bus` maps port addresses to board peripherals, timer, UART model,
   `SLOW_ECHO` and SPI. It returns read data and `io_ready` to the CPU.
8. Architectural state commits only on the execute rising edge and `retire`
   identifies that commit. The next FETCH observes the new PC or loaded
   branch target.

This structure makes debugging local: if a result, PC or flag is wrong, the
trace can distinguish decoder-field selection, register read, ALU/writeback,
control qualification and the rising-edge commit.

## 2. Team and task delegation

The project specification (§4.2, requirement R12) groups the baseline RTL
into three areas. The team confirmed the following member-to-group assignment:
The portrait cards below follow the specification's Member A, Member B,
Member C order. Click a portrait to open its full-size image.

<table>
  <thead>
    <tr><th>Team member</th><th>Assigned responsibility and RTL scope</th></tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><a href="report/images/Ali_Hyder_Khan.png"><img src="report/images/Ali_Hyder_Khan.png" width="180" alt="Portrait of Ali Hyder Khan"></a><br><strong>Member A · Ali Hyder Khan</strong></td>
      <td><strong>Fetch and decode</strong><br>Program counter, instruction memory, and instruction-field decoder.<br><code>rtl/prog_counter.v</code>, <code>rtl/instr_memory.v</code>, <code>rtl/instr_decoder.v</code></td>
    </tr>
    <tr>
      <td align="center"><a href="report/images/Khan_Muhammad.png"><img src="report/images/Khan_Muhammad.png" width="180" alt="Portrait of Khan Muhammad"></a><br><strong>Member B · Khan Muhammad</strong></td>
      <td><strong>Datapath</strong><br>Register file, arithmetic/logic unit, and architectural flags.<br><code>rtl/register_file.v</code>, <code>rtl/alu.v</code>, <code>rtl/flags_reg.v</code></td>
    </tr>
    <tr>
      <td align="center"><a href="report/images/Mohsin_Ali_Raza.png"><img src="report/images/Mohsin_Ali_Raza.png" width="180" alt="Portrait of Mohsin Ali Raza"></a><br><strong>Member C · Mohsin Ali Raza</strong></td>
      <td><strong>Control, memory, and I/O</strong><br>Control FSM, data memory, and memory-mapped I/O bus with ready/wait handling.<br><code>rtl/control_unit.v</code>, <code>rtl/data_memory.v</code>, <code>rtl/io_bus.v</code></td>
    </tr>
  </tbody>
</table>

The specification lists <code>dsd8_cpu</code> and <code>dsd8_top</code> as
shared integration modules. The team also developed and integrated the SPI
master add-on together. Cross-module verification and report preparation are
team deliverables; individual ownership of those activities is not assigned
here.

## 3. Implementation schedule

The following Gantt chart summarizes the course-aligned six-week implementation
sequence. It is a milestone plan rather than a reconstructed timesheet.

![DSD-8 project implementation Gantt chart](report/images/project-gantt-chart.svg)

*Figure G1 — Planned implementation milestones across Weeks 11–16. *

The milestones show implementation evidence in the current project tree.
They do not establish the dates on which work was completed or submitted.

## 4. Tools used

| Tool | Purpose in this project | Use/status |
| --- | --- | --- |
| Visual Studio Code | Edit RTL, Python, HTML/CSS/JavaScript, and project documentation. | Development workspace |
| Icarus Verilog (`iverilog`, `vvp`) | Compile RTL and execute testbenches and dashboard simulations. | Used for reported local simulation results |
| Verilator | Static RTL lint with `--lint-only -Wall`. | Used on baseline and SPI-enabled tops |
| Python 3 | Assembler, reference simulator, regression runners, and Flask API. | Used |
| Flask | Serve the local browser dashboard and its API. | Used |
| GTKWave | Inspect generated VCD waveforms in a dedicated viewer. | Optional; VCD inspection is also available in the dashboard |
| GNU Make | Convenience targets for lint, unit tests, and conformance. | Optional command runner |
| ModelSim / Siemens Questa | Alternative HDL simulator and waveform-debugging environment. | Not used for the results in this README |
| EDA Playground | Browser-based environment for isolated HDL experiments. | Not used for the results in this README |
| Yosys | Open-source RTL synthesis and generic logic statistics. | **YoWASP Yosys 0.71 used for generic `-noabc` synthesis of both top levels; no FPGA mapping was run.** |

The tests documented here were run with Icarus Verilog, not ModelSim or EDA
Playground. Tool descriptions should not be read as claims that every listed
tool was used.

### Why these tools

Icarus Verilog was selected for repeatable local compile-and-simulate runs
from scripts and testbenches. ModelSim/Questa is a capable alternative with
an integrated debugging environment, while EDA Playground is convenient for
small shareable experiments; neither produced the results reported here.
Verilator complements simulation by checking the complete RTL hierarchy for
lint issues, but lint is not synthesis. GTKWave is useful for opening VCD
files outside the dashboard; the dashboard is more convenient for the
project's captured program traces and SPI examples.

### Yosys RTL synthesis

#### What synthesis contributes

Yosys verifies that the selected Verilog hierarchy can be elaborated and
lowered into a structural representation. It is therefore used here as a
hierarchy, RTL correctness and generic-logic check, rather than as a substitute
for target-specific FPGA implementation.

The recorded synthesis used **YoWASP Yosys 0.71** with `synth -noabc`.
Deferred elaboration loads the complete RTL source set; hierarchy checking
resolves the selected top and connected modules; synthesis lowers processes
and optimizes combinational/sequential structures; `stat` reports the resulting
generic hierarchy. The instruction ROM image is staged in `program.hex`
because `instr_memory.v` uses `$readmemh`.

#### How the DSD-8 flow was performed

The baseline and SPI-enabled tops were synthesized as separate configurations
from the same RTL source set. `dsd8_top` includes the processor, memory,
timer/display system and I/O path. `dsd8_spi_top` includes the same baseline
material plus `spi_master.v`. A representative instruction image was staged
before synthesis and removed after the runs so that the repository did not
retain a synthesis-only image under the default ROM name.

| Yosys top | Generic cells (`stat`, hierarchy total) | Difference |
| --- | ---: | ---: |
| `dsd8_top` | 5,868 | Baseline |
| `dsd8_spi_top` | 6,149 | +281 cells in the SPI-enabled hierarchy |

These are generic Yosys cells after memory mapping, not FPGA LUTs, device
resources, or a physical gate-area estimate. The 256 × 8 data RAM was mapped
to generic flip-flops and logic in this flow (2,048 enabled flip-flops are
visible in `stat`); a target-specific synthesis flow may infer or map memory
differently. The `-noabc` option intentionally skips ABC technology mapping.
No target FPGA, timing constraints, pin constraints, memory-initialization
validation, or board measurement was available, so no maximum frequency,
device utilization, or hardware-performance claim follows from these counts.

The reproducible command sequence for each top is:

```text
read_verilog -defer rtl\alu.v rtl\control_unit.v rtl\data_memory.v rtl\dsd8_cpu.v rtl\dsd8_spi_top.v rtl\dsd8_system.v rtl\dsd8_top.v rtl\flags_reg.v rtl\instr_decoder.v rtl\instr_memory.v rtl\io_bus.v rtl\prog_counter.v rtl\register_file.v rtl\spi_master.v
hierarchy -check -top dsd8_top
synth -top dsd8_top -noabc
stat -top dsd8_top
```

For the second run, use `dsd8_spi_top` instead of `dsd8_top` on the
`hierarchy`, `synth`, and `stat` commands. Run from the repository root with
the temporary `program.hex` image in place; remove that temporary copy after
the synthesis run. A generic count is useful for comparing builds, but
device-specific mapping, timing, RAM initialization support, and board timing
still require a selected target and target-specific tools.

#### Meaning of the synthesis stages

- **`read_verilog -defer`:** loads Verilog definitions without requiring every
  elaboration detail before the top is selected. It allows Yosys to resolve
  the complete source set and then check the requested hierarchy.
- **`hierarchy -check -top`:** confirms that the selected top is present,
  connected modules resolve, and the hierarchy is internally consistent.
  This is a structural synthesis check, not a functional test.
- **`synth -noabc`:** lowers RTL processes, removes/merges suitable
  structures, and optimizes combinational and sequential logic. Memories
  that Yosys can infer are lowered generically. The `-noabc` option leaves
  out ABC technology optimization and technology mapping.
- **`stat -top`:** reports the generic cells and hierarchy totals remaining
  after the generic synthesis passes. Its primary value here is confirming
  that both configurations synthesize and comparing the added SPI hierarchy.

The +281 generic-cell increase is the difference between the selected
hierarchy totals in this Yosys flow. It is evidence that the SPI wrapper,
divider, transfer controller, status and RX/TX shifter structures add
structural logic beyond the baseline hierarchy. It does not state that an
FPGA will consume exactly 281 LUTs or 281 registers. A target tool can infer
RAM differently, use dedicated primitives and perform optimization not
included in this generic `-noabc` run.

![Yosys generic synthesis flow and generic cell comparison](report/images/yosys-synthesis-flow.svg)

*Figure S1 — Yosys generic RTL synthesis flow. The selected Verilog
hierarchy is read and checked, `synth -noabc` lowers and optimizes the RTL,
and `stat` reports generic cells. The 5,868/6,149 counts are structural
comparison evidence, not FPGA LUTs or timing results.*

| Tool choice | Strength for this project | Limitation / why it is not the only evidence |
| --- | --- | --- |
| Icarus Verilog | Lightweight command-line RTL simulation; works with the repository's self-checking benches and automation. | Simulation covers tested scenarios only; it does not report target FPGA timing or resources. |
| Verilator | Fast whole-hierarchy linting and useful structural diagnostics. | `--lint-only` does not produce a synthesized netlist or prove behavior. |
| ModelSim / Questa | GUI-based simulation, wave inspection, and debugging; a strong alternative for coursework. | Not used for the recorded results; a separate run would be needed for comparison. |
| EDA Playground | Rapid sharing and testing of small, self-contained HDL examples. | The complete project depends on local source trees, images, scripts, and test assets; it is not the evidence source used here. |
| Yosys | Open-source RTL synthesis and generic logic/cell statistics. | Generic `-noabc` synthesis completed; no FPGA technology mapping or physical result is reported. |

## 5. System design requirements

### 5.1 Processor organization

#### Why the baseline is organized this way

The DSD-8 follows a Harvard-style model: instruction and data storage occupy
separate address spaces. A 512-word instruction ROM supplies 16-bit words,
while a 256-byte data RAM stores operands and load/store targets. Keeping
these spaces separate makes instruction fetch independent of data-memory
writes and gives the control unit a simple architectural model.

The three-state FSM is intentionally compact. `FETCH` prepares the instruction
word, `EXECUTE` calculates and qualifies an architectural action, and `HALT`
holds after retirement of the halt instruction. The processor does not use
pipeline stages or forwarding; one instruction is owned by the control FSM
at a time.

| Property | Implemented design |
| --- | --- |
| Data and instruction width | 8-bit data path; 16-bit instruction word |
| General-purpose registers | Eight 8-bit registers, `R0`–`R7` |
| Program counter | 9 bits; addresses 512 instruction words |
| Instruction memory | 512 × 16-bit ROM, initialized from a `$readmemh` image |
| Data memory | 256 × 8-bit RAM; initialized to zero in simulation |
| Control FSM | `FETCH`, `EXECUTE`, and `HALT` |
| Arithmetic flags | `Z` zero, `N` negative, `C` carry/no-borrow, `V` signed overflow |
| I/O | 8-bit port address/data path with request/ready handshake |
| Reset | Synchronous, active-low reset on the synchronous state elements |

Instruction memory and data memory are separate, Harvard-style spaces. The
processor holds the current PC through fetch and execute; on a successful
execute/commit cycle it updates the architectural destination and advances
or loads the PC. An I/O instruction that is not ready remains in `EXECUTE`
with its request held until completion. `HLT` retires once and then holds the
processor halted until reset.

Data RAM's zero initialization is verified in simulation. Confirm the
target FPGA's memory initialization and synthesis behavior before relying on
it in hardware.

### 5.2 Instruction set

The instruction word uses a four-bit opcode and opcode-dependent fields.
There are sixteen opcode values; the branch family shares the conditional
branch opcode and selects the condition in an instruction field.

![DSD-8 instruction word format cheat sheet](report/images/isa-quick-reference.svg)

*Figure 2 — DSD-8 16-bit instruction formats. The opcode occupies
`instr[15:12]`; the remaining bits are interpreted by opcode. Fields
deliberately overlap—for example, bits `[11:9]` are a destination register
for some operations and a branch condition for `Bcc`. The decoder exposes
the slices without opcode-specific interpretation; control and datapath
logic decide which fields are meaningful.*

Read Figure 2 together with the instruction table below: R-format ALU
operations use three register fields; `LDI` carries an 8-bit immediate;
`JMP`/`Bcc` use a 9-bit absolute target; and I/O uses one register, a
direction bit, and an 8-bit port. `IN` sets the direction bit to zero and
writes the selected register; `OUT` sets it to one and takes its source
register from the same `[11:9]` field.

| Opcode / family | Assembly form | Operation |
| --- | --- | --- |
| `0x0` | `NOP` | No architectural data operation |
| `0x1` | `LDI Rd, imm8` | Load an 8-bit immediate into a register |
| `0x2` | `LD Rd, [Rs1]` | Load from data memory |
| `0x3` | `ST [Rs1], Rs2` | Store to data memory |
| `0x4`–`0x8` | `ADD`, `SUB`, `AND`, `OR`, `XOR Rd, Rs1, Rs2` | Arithmetic and bitwise operations |
| `0x9`–`0xA` | `SHL Rd, Rs1`, `SHR Rd, Rs1` | Shift by one; `SHR` is logical |
| `0xB` | `CMP Rs1, Rs2` | Subtract for flags without register writeback |
| `0xC` | `JMP addr9` | Absolute 9-bit jump |
| `0xD` | `BEQ`, `BNE`, `BCS`, `BCC`, `BMI`, `BPL`, `BVS`, `BVC addr9` | Conditional absolute branch |
| `0xE` | `IN Rd, port` / `OUT port, Rs` | Memory-mapped I/O read/write |
| `0xF` | `HLT` | Retire and enter the halted state |

| Branch | Condition tested from the saved flags |
| --- | --- |
| `BEQ` / `BNE` | `Z=1` / `Z=0` |
| `BCS` / `BCC` | `C=1` / `C=0` |
| `BMI` / `BPL` | `N=1` / `N=0` |
| `BVS` / `BVC` | `V=1` / `V=0` |

The assembler also provides `MOV` and `NOT` conveniences. They are encoded
using existing `OR` and `XOR` instructions; they do not add hardware opcodes.

The ALU and flags register use the flag order `{Z, N, C, V}`. `CMP` updates
flags but does not write a register. For subtraction and compare, carry is
the no-borrow convention: `C = 1` means the unsigned subtraction did not
borrow. Logic operations clear carry and overflow; shifts place the shifted
bit in carry.

### 5.3 Memory-mapped I/O

| Port | Access | Device / behavior |
| --- | --- | --- |
| `0x00` | Read | Eight input switches |
| `0x01` | Read | Five buttons in the low bits; upper bits read zero |
| `0x02` | Write | Eight LED outputs |
| `0x10` | Write | Seven-segment display value |
| `0x11` | Write | Seven-segment digit enables |
| `0x20` | Write | Simulation UART transmit |
| `0x21` | Read | Simulation UART receive byte |
| `0x22` | Read | Simulation UART receive status |
| `0x30` | Read | 8-bit timer count in the integrated system; matching reference-model count in the conformance harness |
| `0x31` | Write | Timer control: bit 0 enables counting; bit 1 clears the count |
| `0x40` | Read/write | Deterministic `SLOW_ECHO` model; can introduce wait cycles |
| `0x50`–`0x53` | Read/write | SPI master registers |

The UART transmit/receive queues are simulation models and are not exposed as
physical UART pins on the baseline board wrapper. The timer count/control
registers and a deterministic `SLOW_ECHO` responder are present in
`rtl/dsd8_system.v`; matching reference behavior is used by the conformance
harness. Unmapped reads return zero and unmapped writes are discarded without
an indefinite stall.

### 5.4 Timer register behavior

### Timer/counter concepts

In digital systems, a timer normally counts clock edges, either until a
terminal value or in a free-running wrap-around mode. A counter may count
an internal processor clock or an external event. Commercial timers often
include a prescaler, compare/capture registers, interrupt/compare outputs,
reload values and one-shot or PWM modes. These features provide a way to
divide clock frequency or produce periodic events, but they require
additional registers and control logic.

The DSD-8 implementation intentionally uses the processor clock directly.
There is no programmable prescaler, capture input, compare match, interrupt
request or PWM output. Its behavior is therefore simple enough to describe
exactly: write control, wait one clock for the synchronous register update,
read count, and clear as needed.

### Implemented timer behavior

The timer is an eight-bit counter in `dsd8_system`, not a timer with a
programmable frequency divider. Writing `0x31` loads `timer_enable` from data
bit 0. If data bit 1 is also set, the same clock edge clears `timer_count`.
While enabled, the counter increments once per processor clock and wraps
naturally from `0xFF` to `0x00`; software reads the current value at `0x30`.
Because the control-write branch takes priority over the increment branch,
the counter does not increment on the same edge that writes timer control.
Figure 3 illustrates the register-to-counter path and the absence of a
prescaler. The reference model in `sim/peripherals.v` implements the matching
control/count behavior for instruction-level regression tests.

![DSD-8 timer control and count register path](report/images/timer-register-map.svg)

*Figure 3 — Timer port map and update path. `0x31[0]` enables counting and
`0x31[1]` clears the count; `0x30` reads the eight-bit count. The design has
no programmable prescaler, so the count rate while enabled is the processor
clock.*

The reset and initialization distinction matters: the timer's counter and
enable flag are synchronously reset in `dsd8_system`; the standalone
`data_memory` has no reset pin and instead initializes its array at
simulation start. Do not conflate the timer's reset behavior with data-RAM
initialization.

Example control sequences make the register behavior concrete:

| Software operation | Data written to `0x31` | Result |
| --- | ---: | --- |
| Start counting | `0x01` | `timer_enable=1`; the count increments once per processor clock on subsequent edges. |
| Clear and continue | `0x03` | Clear has priority over increment; the count is reset to zero and enable remains set. |
| Stop counting | `0x00` | Enable clears; the count holds its current value. |
| Software read | `IN Rd,0x30` | `Rd` receives the current eight-bit count; the read does not clear or modify it. |

The result wraps from `0xFF` to `0x00` while enabled. A software loop that
polls or compares the count may observe an interval of 256 processor clocks
between successive low or high count matches, but only if no reset or clear
occurs. This wrap behavior is a local design fact, not a measured board
frequency.

## 6. Additional hardware: SPI master

### Industrial SPI model

Serial Peripheral Interface (SPI) is a synchronous master/slave protocol:
the master provides SCLK, selects a peripheral with chip select or an
equivalent slave-enable line, and exchanges data through MOSI and MISO.
Each clock transition is used to shift a bit while the other side shifts
it through its receive register. The exchange is therefore full-duplex even
when software only needs to transmit or receive.

An industrial SPI controller is normally defined by clock polarity (CPOL),
clock phase (CPHA), word length, clock prescaling and chip-select behavior.
The four conventional modes place the idle clock level and the sampling edge
around the transition. A controller may support multiple slaves, each with
its own select line; programmable FIFO depths and DMA/interrupt events for
large transfers; configurable packet length; hardware CRC or error status;
and setup/hold timing that differs by device and voltage.

This project implements the smallest useful subset. It uses:

- one master and one simulated/slave boundary;
- one active-low chip select;
- CPOL = 0 and CPHA = 0, or SPI Mode 0;
- eight bits per frame, MSB first;
- one processor-clock-derived divider;
- separate TX and RX shift registers;
- one-byte RX storage and polling through `RX-valid`;
- no FIFO, DMA, interrupt, CRC, configurable word width or multi-slave select.

These omissions are intentional simplifications, not missing SPI features
that are claimed but undocumented. They keep the transfer logic small enough
to explain, test and demonstrate while preserving the standard Mode 0
clock/data relationship.

### 6.1 Why SPI is an I/O peripheral

The SPI controller is a memory-mapped I/O peripheral on the existing bus.
The CPU sends ordinary port requests; the I/O bus decodes the SPI address
range and forwards the request, write data, read data, and ready handshake.
If the master cannot accept a request yet, `io_ready` stays low and the CPU
waits without retiring the instruction.

`dsd8_spi_top` enables the SPI master and exposes `spi_miso`, `spi_mosi`,
`spi_sclk`, and active-low `spi_cs_n`. The baseline `dsd8_top` sets
`SPI_ENABLE=0`, keeps its original ports, and leaves SPI inactive.

### 6.2 SPI hardware and signal flow

Figure 4a introduces the conventional Mode 0 master/slave roles: the master
generates SCLK and active-low chip select, sends MOSI, and receives MISO.
Figure 4b then maps those roles to this repository's implementation. Follow
its blue request path from the CPU through the I/O bus to the SPI registers:
the port address selects a register, and `io_wdata` carries the transmit
byte. The divider and transfer controller schedule SCLK edges; the TX
shifter presents bits on MOSI, and the RX shifter samples MISO on rising
edges. Status and received data return over the bus. `io_ready` prevents a
new divider or transmit write from being accepted during an active frame.

The supplied Figure 4a is a general teaching illustration, not a schematic
of this project's RTL. DSD-8 implements the SPI master; the dashboard test
bench models the slave response by driving MISO with a configured byte. It
does not implement the separate slave-side FSM and shift registers shown
on the right of that conceptual diagram.

In the worked exchange, software writes `0xA6` to `0x52`. The master sends
`1 0 1 0 0 1 1 0` on MOSI, most-significant bit first. At the same time, the
simulated slave supplies `0 1 0 1 1 0 1 0` on MISO, forming `0x5A`.
Software polls status at `0x51` until `RX-valid` is set, then reads `0x53`.
This is a full CPU-to-peripheral transaction, not just a waveform applied
directly to the SPI module.

![Generic SPI Mode 0 master/slave architecture reference](report/images/SPI.jpeg)

*Figure 4a — General SPI Mode 0 teaching diagram. It illustrates the
master/slave signal directions, full-duplex data exchange, and the rule that
the receiver samples on rising SCLK edges while the transmitter changes data
on falling edges. Its slave-side hardware is conceptual and is not part of
the DSD-8 RTL; see Figure 4b for the implemented boundary.*

![DSD-8 SPI master hardware blocks and CPU-to-pin-to-CPU signal flow](report/images/spi-master-block.svg)

*Figure 4b — Implemented DSD-8 SPI master path and functional blocks. The
CPU accesses ports `0x50`–`0x53` through the I/O bus; status/read data and
the ready handshake return to the CPU. The divider controls half-period
timing, the transfer controller counts eight bits, and separate TX/RX
shifters connect the CPU byte to MOSI/MISO. SCLK and active-low `CS_n` frame
the exchange. The MISO response is supplied by the simulation slave model,
not an external device or a second RTL slave.*

### 6.3 SPI register map

| Port | Access | Meaning |
| --- | --- | --- |
| `0x50` | Read/write | Clock divider; reset default is zero. Divider writes wait while a frame is active. |
| `0x51` | Read | Status: bit 0 = busy; bit 1 = received byte valid; bits 7:2 = zero. |
| `0x52` | Write | Write one byte to start an 8-bit full-duplex frame. |
| `0x53` | Read | Return received byte; reading valid data clears `RX-valid`. No-valid reads return zero. |

For the SPI transaction, the CPU's `IN`/`OUT` instructions move values
through these four ports:

- **`0x50` — divider input/output:** software writes `D` to set the serial
  clock ratio. The value is read back at the same port. A divider write is
  accepted only when the current frame is not busy.
- **`0x51` — status input:** `IN R2, 0x51` reads an 8-bit status byte.
  `R2[0]` is `busy`; `R2[1]` is `RX-valid`. The upper six bits read zero.
  Software masks bit 1 with `0x02` and polls until that bit becomes one.
- **`0x52` — transmit byte input:** `OUT 0x52, R0` writes `R0` to the TX
  register and starts a full-duplex frame. The byte is shifted out on MOSI
  most-significant bit first.
- **`0x53` — received byte input:** `IN R1, 0x53` reads the completed byte
  from MISO. A valid read clears `RX-valid`; before a completed byte is
  valid, the read returns zero.

![SPI memory-mapped register and status bit layout](report/images/spi-register-map.svg)

*Figure 5 — SPI register map. In status port `0x51`, bit 0 is `busy`, bit 1
is `RX-valid`, and bits 7:2 read as zero. Port `0x52` is a transmit byte, not
a clock-frequency setting. The clock setting is divider `D` at `0x50`;
`fSCLK = fCPU / [2 × (D + 1)]`. Thus `D=0` gives `fCPU/2` and `D=3` gives
`fCPU/8`; these are ratios, not measured physical frequencies.*

### 6.4 SPI standard, operating assumptions, and software protocol

The serial framing follows SPI Mode 0 (CPOL = 0, CPHA = 0): SCLK idles low,
the receiving side samples on rising edges, and the transmitting side
changes data on falling edges. The implementation is a single-master,
single-slave, eight-bit, MSB-first transfer. MOSI and MISO operate
simultaneously, so each byte sent also clocks in one byte.

The design intentionally keeps the peripheral small. It has one receive
byte, not a FIFO; no interrupt or queued-frame mechanism; and one chip-select
output. Software polls `RX-valid` and consumes the byte before starting
another transfer. Starting a new frame clears `RX-valid`, so an unread reply
is discarded. These are implementation assumptions and limits, not features
of the SPI standard itself.

- **Mode 0:** SCLK idles low and MISO is sampled on rising SCLK edges.
- **MSB first:** the most-significant bit is transmitted first.
- **One byte per frame:** `CS_n` goes low for the eight-bit transfer and high
  when the frame completes.
- **Clock divider:** each SCLK half-period is `divider + 1` processor clocks.
  The pin-level frame therefore takes `16 × (divider + 1)` processor clocks.
- **Single-byte receive storage:** this is not a FIFO. Software must consume
  the received byte before starting another frame; a later TX start clears
  `RX-valid` and discards an unread byte. A TX or divider write waits only
  while the current frame is busy. Status reads remain possible while busy,
  and reading `0x53` before RX-valid returns zero. This avoids making the CPU
  wait for software to perform an operation it cannot yet execute.

The transaction is: optionally write the divider, write a TX byte, poll
status bit 1 until `RX-valid` is set, then read the byte from `0x53`. SPI is
full-duplex: the received byte is shifted in while the transmitted byte is
shifted out.

At RTL level, the TX write loads the first transmit bit onto `spi_mosi`,
clears the receive shift register and `RX-valid`, lowers `CS_n`, loads the
divider counter and sets `busy`. The divider counter counts down to zero;
each terminal count toggles SCLK. On a low-to-high transition, MISO is shifted
into the receive register. On a high-to-low transition, the transmit shifter
advances and the next MOSI bit is selected. After eight rising sample edges
and the final falling edge, the master releases `CS_n`, clears `busy`,
copies the received byte to the RX data register and sets `RX-valid`. Reading
`0x53` returns the byte and clears the valid flag.

Figure 6 shows a Mode 0 example with transmitted `0xA6` and simulated
received `0x5A`. It is a protocol timing illustration; the dashboard's
separate captured waveform is evidence from a particular RTL simulation run.

![SPI Mode 0 bit timing, MSB first, with TX 0xA6 and RX 0x5A](report/images/spi-mode0-timing.svg)

*Figure 6 — One conceptual SPI Mode 0 frame. The master holds `CS_n` low
across eight bits, presents MOSI before each rising edge, samples MISO on
each rising edge, and updates MOSI on falling edges. The values shown are
the demonstration bytes, not a physical-device capture.*

For divider `0`, the frame occupies about 16 processor clocks at the pins.
For divider `3`, it occupies about 64 processor clocks. CPU instructions
used to poll the status register add software overhead.

### 6.5 Assembly example: one-byte exchange

```asm
; Send 0xA6, wait for the simulated/connected slave, then read its reply.
LDI R0, 0xA6
LDI R3, 0x02       ; mask for status bit 1: RX-valid
OUT 0x52, R0       ; launch the SPI frame
POLL: IN R2, 0x51  ; read status
AND R2, R2, R3     ; isolate RX-valid
BEQ POLL           ; repeat while RX-valid is zero
IN R1, 0x53        ; read received byte and clear RX-valid
HLT
```

In the dashboard, the simulated slave response is configurable. This
demonstrates the CPU-to-bus-to-peripheral transaction and the serial pin
timing in RTL simulation. It does not replace testing with a physical slave.

### 6.6 SPI demonstrations

Six assembly examples are included:

1. **One-byte exchange** — transmit `0xA6`, wait for `RX-valid`, read one reply.
2. **Slower clock** — set divider `3` for an easier-to-inspect waveform.
3. **Two transfers** — read each response before starting the next transfer.
4. **Reply validation** — compare the received byte and report pass/fail on LEDs.
5. **Three-byte sequence** — send three frames and consume each response.
6. **Clock change between transfers** — compare divider `0` and divider `3`.

The SPI-specific testbenches check the master and the processor-to-SPI
integration. See [`doc/spi.md`](doc/spi.md) for additional protocol details.

### Demonstration coverage and interpretation

| Demonstration | Input and configuration | What is observed | Engineering purpose |
| --- | --- | --- | --- |
| One-byte exchange / clock setting | Divider `D=0` or `D=3`, TX byte `0xA6`, simulated RX `0x5A` | 8 MOSI bits, 8 MISO sample edges, `CS_n` low for frame, RX-valid set; D=0 gives 16 pin clocks, D=3 gives 64 | Demonstrates the complete CPU/I/O/SPI/return-read path and both implemented clock settings |
| Slower clock | Divider `D=3` | SCLK half-period is 4 processor clocks; frame occupies about 64 processor clocks at the pins | Makes clock and bit timing easier to inspect |
| Two transfers | Separate TX bytes and separate RX reads | RX-valid is consumed before the next TX start | Demonstrates RX-valid clearing and single-byte receive discipline |
| Reply validation | Configured transmitted/reply pair | LED/pass/fail or register comparison identifies a mismatch | Separates frame completion from content correctness |
| Three-byte sequence | Three successive frames with RX consumption | Three chip-select frames and three received bytes | Demonstrates repetition and back-to-back software control |
| Clock change | Divider `D=0`, then divider `D=3` | SCLK period changes between frames without changing byte format | Demonstrates software-controlled clock-divider change |

The divider examples do not claim a measured physical frequency. They are
RTL-derived ratios: `D=0` gives `fSCLK = fCPU/2`, while `D=3` gives
`fSCLK = fCPU/8`. A divider capture also distinguishes two useful counts:
16 processor clocks for a divider-0 frame and 64 processor clocks for a
divider-3 frame at the serial pin boundary. Software I/O and polling add
processor instructions outside this frame count.

The timer and UART-simulation examples in the baseline should not be confused
with additional add-ons. The timer can be demonstrated with enable (`0x01`),
clear-and-enable (`0x03`) and disable (`0x00`) configurations. UART ports
`0x20–0x22` provide simulation TX/RX/status behavior only; the repository does
not expose physical UART pins or a serial framing engine. A floating-point
unit is not implemented, so no FPU calculation or FPU hardware result is
claimed.

## 7. Development process

The implementation was built up from the frozen specification and verified
in layers:

1. **Translate requirements:** record the instruction fields, reset behavior,
   architectural state, module ports, and trace contract.
2. **Implement leaf modules:** develop the PC, instruction memory/decoder,
   register file, ALU/flags, data memory, and I/O bus.
3. **Integrate the CPU:** connect operand selection, writeback, control,
   branch behavior, and instruction retirement.
4. **Run integration programs:** compare the RTL retirement trace with the
   Python reference simulator for directed assembly programs.
5. **Add SPI at the I/O boundary:** introduce the memory-mapped master and
   optional SPI wrapper while retaining baseline top-level ports.
6. **Build the dashboard flow:** use the project assembler and Icarus to run
   the real RTL and show state, traces, and VCD-derived waveforms.
7. **Investigate failures:** use unit-test output, trace diffs, and waveform
   inspection to locate and correct defects.

### Key design decisions

| Decision | Reason |
| --- | --- |
| Use `FETCH`, `EXECUTE`, and `HALT` states | Separates instruction fetch from architectural commit and provides a stable state while I/O is waiting. |
| Hold PC/current instruction through a wait | Keeps the port request and operands stable until the peripheral reports ready. |
| Retire in the successful execute cycle | Makes the retirement trace correspond to the same instruction and state update. |
| Keep SPI behind the existing I/O interface | Allows software control without adding instructions or changing baseline wrapper ports. |
| Keep SPI optional with `SPI_ENABLE` | Preserves a baseline top while providing a separate top with serial pins. |
| Compare full retirement traces | Detects divergence at the instruction where PC, writeback, memory, flags, or retirement first differs. |

The local Python assembler/reference simulator generates expected
conformance behavior. Because it is a shared project dependency, a common
mistake in both reference and RTL assumptions remains a possible source of
false agreement.

## 8. Module-by-module implementation

| Module | Inputs / outputs at its boundary | RTL operation and role |
| --- | --- | --- |
| `prog_counter` | `clk`, active-low synchronous `rst_n`, `pc_en`, `pc_load`, `branch_addr`; 9-bit `pc` out | Resets to 0; holds when disabled; otherwise increments modulo 512 or loads the absolute target. |
| `instr_memory` | 9-bit address in, 16-bit instruction out; `IMAGE` parameter | 512-word `$readmemh` ROM with combinational read. The PC is the address; there is no separate instruction-register stage. |
| `instr_decoder` | 16-bit word in; opcode, register, immediate, address, condition, port, direction slices out | Pure bit extraction. Overlapping slices are intentional; interpretation belongs to control/datapath logic. |
| `register_file` | Two 3-bit read addresses / two 8-bit combinational values; one write address/data/enable | Eight 8-bit registers. Synchronous active-low reset clears all registers; a write commits on a rising edge. Reads are not write-through. |
| `alu` | Two 8-bit operands and the instruction opcode; 8-bit result plus `Z,N,C,V` | Combinational add/subtract, bitwise operations, one-bit logical shifts and compare subtraction. `CMP` uses the result only for flags. |
| `flags_reg` | Clock/reset, write enable, `{Z,N,C,V}` input/output | Holds architectural condition flags; updates only on the arithmetic/logical/shift/compare instructions specified to affect flags. |
| `data_memory` | 8-bit address and write data; write enable; 8-bit combinational read data | 256 × 8 RAM with synchronous writes. It has no reset port; an `initial` block zeroes it for simulation. FPGA initialization remains to be synthesized and checked. |
| `control_unit` | Clock/reset, opcode, branch condition, flags, `io_ready`; PC/RF/RAM/I/O/flags enables, writeback select, `retire`, `halted` out | Three-state `FETCH`/`EXECUTE`/`HALT` FSM. It generates architectural enables only on a completed execute cycle and holds I/O instructions while not ready. |
| `dsd8_cpu` | Instruction-memory and I/O interfaces; retirement trace outputs | Wires decode, register reads, ALU, flags, data RAM, control, writeback and PC together; qualifies IN/OUT direction and reports the retiring instruction's effects. |
| `io_bus` | CPU request (`io_port`, `io_wdata`, `io_rd`, `io_wr`) and ready/read data; board/peripheral/SPI interfaces | Decodes the port map, selects read data, forwards peripheral requests and prevents retirement until an addressed device is ready. |
| `spi_master` | Memory-mapped request/data/ready; `spi_miso`; `spi_sclk`, `spi_mosi`, `spi_cs_n` out | Divider counter, busy/RX-valid flags, bit counter and transmit/receive shift registers implement one-byte Mode 0 frames. |
| `dsd8_system` | Clock/reset, switches/buttons, LEDs/display, halted; SPI pin boundary | Instantiates processor, memories, bus, timer, display logic, deterministic `SLOW_ECHO`, and conditionally the SPI master. |
| `dsd8_top` | Original baseline board ports; no serial SPI pins | Instantiates `dsd8_system` with `SPI_ENABLE=0`; keeps the original top-level interface unchanged. |
| `dsd8_spi_top` | Baseline board ports plus `spi_miso` input and `spi_sclk`, `spi_mosi`, `spi_cs_n` outputs | Enables the same SPI master for the SPI demonstration/integration path. |

### Engineering analysis of the major components

The following sections explain each major block in terms of its purpose,
implementation, control/data interaction, verification and limitations.

#### Program counter and instruction memory

1. **What and why:** the 9-bit `prog_counter` supplies the address of the
   current 16-bit instruction. It is needed so the processor can fetch,
   advance, jump, branch or hold at a stable instruction address.
2. **How it works:** `pc_en` permits a sequential or branch update,
   `pc_load`/`branch_addr` select an absolute target, and the PC holds
   otherwise. Increment uses modulo-512 behavior. `instr_memory` performs a
   combinational `$readmemh` lookup from the 9-bit address.
3. **Implementation interaction:** `control_unit` controls `pc_en` and
   `pc_load`; `instr_decoder` interprets the returned word. In `FETCH`, PC
   is allowed to address the ROM without architectural commit. In
   `EXECUTE`, the old PC supplies branch/sequence context until the final
   edge decides the next PC.
4. **Demonstration:** `tb_prog_counter.v`, `tb_instr_memory.v`, conformance
   PC-wrap tests and GTKWave `imem_addr`/`imem_data` lanes demonstrate reset,
   increment, wrap and target loading.
5. **Limitations:** the ROM is word-addressed and initialized from an image;
   instruction self-modifying behavior is not supported.

#### Register file, ALU and flags

1. **What and why:** eight 8-bit registers hold operands and destinations;
   the ALU computes data operations; `flags_reg` preserves Z, N, C and V for
   branches and later instructions.
2. **How it works:** register reads are combinational. The single register
   write commits synchronously and has priority for the rising edge.
   `alu.v` performs add/subtract, AND/OR/XOR and one-bit shifts. `CMP`
   consumes the subtraction result only for flags.
3. **Implementation interaction:** decoded register addresses select inputs;
   `control_unit` selects writeback for immediate, ALU, memory or I/O data;
   `flags_reg` only updates on flag-setting instructions.
4. **Demonstration:** `tb_register_file.v`, `tb_alu_example.v`, arithmetic
   conformance programs and carry/overflow GTKWave captures verify writes,
   operands, results and flag edges.
5. **Limitations:** there is no forwarding, cache or pipeline. A multi-cycle
   dependency is resolved by commit order in the register file. Overflow and
   carry follow the implementation conventions documented in the ISA section.

#### Control unit and commit discipline

1. **What and why:** `control_unit.v` determines the sequence and qualifies
   every architectural action. It prevents PC, register, memory and I/O
   effects from occurring incorrectly.
2. **How it works:** `FETCH`, `EXECUTE` and `HALT` form a three-state FSM.
   Fetch enters execute. A ready execute period asserts the required write
   enables and `retire`; an unready I/O period suppresses them and holds the
   FSM in execute.
3. **Implementation interaction:** the FSM consumes opcode, branch condition,
   flags and `io_ready`, and drives PC/RAM/register/I/O/flags controls. It
   therefore resolves decode information, peripheral readiness and commit
   timing in one place.
4. **Demonstration:** `tb_control_unit.v`, CPU/integration benches, I/O wait
   timing diagrams and retirement-trace conformance tests verify state
   transitions and one pulse per completed instruction.
5. **Limitations:** the FSM is a simple two-active-state processor, not a
   pipelined or out-of-order implementation. I/O wait length directly
   increases program cycles.

#### Data memory and I/O bus

1. **What and why:** separate data storage and memory-mapped peripherals keep
   RAM addresses distinct from port addresses. The I/O bus provides request,
   read data and ready/complete signals.
2. **How it works:** `LD` and `ST` use register-held addresses. Data RAM reads
   combinationally and writes synchronously. `io_bus.v` decodes ports,
   forwards reads/writes and routes ready from selected peripherals.
3. **Implementation interaction:** CPU I/O instructions share opcode `0xE`;
   direction determines `io_rd` or `io_wr`. A not-ready operation holds its
   instruction in execute and prevents PC or register commit.
4. **Demonstration:** `tb_data_memory.v`, `tb_io_bus.v`, the memory store/load
   capture, the SLOW_ECHO wait test and unmapped-port tests demonstrate read,
   write, ready and completion behavior.
5. **Limitations:** data RAM simulation initialization is not proof of target
   FPGA memory initialization. Unmapped reads complete with zero and unmapped
   writes are discarded; that behavior is not an external-bus protocol.

#### Timer and SPI peripherals

1. **What and why:** the timer provides a processor-clock-relative free-running
   count. SPI provides a memory-mapped serial add-on for full-duplex data
   exchange without extending the instruction set.
2. **How each works:** timer port `0x30` reads count and `0x31` writes enable/
   clear bits. SPI ports `0x50`–`0x53` configure divider, expose status,
   launch TX data and read RX data. SPI uses a divider counter and TX/RX
   shifters in Mode 0.
3. **Implementation interaction:** both attach behind `io_bus.v` and are
   selected through address/decode and ready logic. Timer behavior is
   integrated in `dsd8_system`; SPI is instantiated only in `dsd8_spi_top`.
4. **Demonstration:** timer conformance behavior, `tb_spi_master.v`,
   `tb_spi_top.v`, six dashboard examples and W5/W6 GTKWave captures.
5. **Limitations:** the timer has no prescaler, compare, capture or interrupt.
   SPI has one RX byte, one chip select, no FIFO/interrupt support and a
   simulated slave response in the dashboard.

The RTL is under [`rtl/`](rtl/). The unit and integration benches are under
[`tb/`](tb/); the assembly regression suite is under
[`tests/conformance/`](tests/conformance/).

### External port scope and peripheral boundary

Both top-level wrappers accept the processor clock and synchronous
active-low reset, eight switch inputs, and five button inputs; both expose
eight LED outputs, seven segment outputs, four active-low digit enables, and
the processor's `halted` indication. Only `dsd8_spi_top` exposes serial SPI
pins. The baseline wrapper does not expose UART RX/TX pins, and the repository
does not claim physical UART testing. Internally, the 8-bit I/O address and
data buses use `io_rd`, `io_wr`, and `io_ready` as a request/completion
handshake. A read returns selected `io_rdata`; an unready request holds the
CPU in `EXECUTE`.

The board-addressed input/output ports occupy `0x00`–`0x11`; the UART and
reference peripherals occupy higher port addresses; SPI is decoded only when
`SPI_ENABLE` is true. Unmapped reads complete with zero, and unmapped writes
complete without changing state. This is important for deadlock prevention:
the bus must return ready for unmapped ports.

### Gradual module integration

| Integration step | Blocks connected | Evidence that the boundary works |
| --- | --- | --- |
| 1. Leaf state/data blocks | PC, instruction memory/decoder, register file, ALU/flags, data memory | Reset, field extraction, read/write semantics, arithmetic and address-edge benches. |
| 2. Baseline CPU | Leaf blocks plus control FSM and write-back paths | CPU bench checks PC/IR, writes, flags, memory effects and one retirement per instruction. |
| 3. Port boundary | CPU plus `io_bus`, board ports, timer/reference peripherals and delayed responder | Port decode, ready hold, and whole-program trace checks. |
| 4. Baseline wrapper | `dsd8_top` plus display/timer and board-facing signals | Top-level simulation checks image loading, halt, LED and display register behavior. |
| 5. SPI extension | Optional SPI instance, SPI-enabled wrapper, simulated slave | SPI unit bench and processor-to-SPI integration bench check frame and register behavior. |
| 6. Software/dashboard | Assembler, reference simulator, RTL runner and VCD-driven interface | Example programs, regressions, API tests, and waveform evidence are exercised through the local toolchain. |

## 9. Instruction execution and timing

The ISA cheat sheet in Figure 2 and opcode table in Section 5.2 are the
reference for the instruction names and fields used here. Every instruction
starts with the same two-state sequence: while the FSM is in `FETCH`, the
9-bit PC addresses the combinational instruction ROM and the decoder sees
that word; the next rising edge changes the FSM to `EXECUTE` without
advancing the PC. In `EXECUTE`, combinational control logic selects ALU,
register, memory, branch, or I/O behavior. If the operation is complete,
`retire` is asserted for that instruction and the rising edge commits its
architectural update. The PC then increments or loads a branch target. If
an I/O operation is not ready, commit and retirement are suppressed and the
FSM remains in `EXECUTE`.

A simple program gives concrete values for this sequence:

```asm
; Add 7 and 5, then display 12 on the LEDs.
LDI R0, 7
LDI R1, 5
ADD R2, R0, R1
OUT 0x02, R2
HLT
```

| Instruction | Commit effect | Typical cycles |
| --- | --- | ---: |
| `LDI R0, 7` | `R0 ← 0x07`; PC advances | 2 |
| `LDI R1, 5` | `R1 ← 0x05`; PC advances | 2 |
| `ADD R2, R0, R1` | `R2 ← 0x0C`; arithmetic flags update | 2 |
| `OUT 0x02, R2` | LED port receives `0x0C` when ready | 2 plus wait cycles if any |
| `HLT` | Retire once; enter `HALT`; PC holds | 2 |

The dashboard capture of this program recorded 10 processor cycles and five
retired instructions. The cycle count is an RTL simulation result, not a
measured board frequency or performance benchmark. Figure 7 expands the
first three instructions over their six clock periods. Each column describes
signals during one period before its ending rising edge; write-enable and
`retire` are active only in the `EXECUTE` columns. The state update occurs
on the edge at the end of that column, which explains why the next `FETCH`
shows the advanced PC and the new register value.

![Cycle-level timing of two LDI instructions followed by ADD](report/images/instruction-cycle-timing.svg)

*Figure 7 — Clock-by-clock execution of `LDI R0,7`, `LDI R1,5`, and
`ADD R2,R0,R1`. Fetch periods hold the PC and do not retire; execute periods
write the destination and pulse retirement once. On the final execute edge,
the ALU result `0x0C` is written to `R2`, the `{Z,N,C,V}` flags become
`0000`, and the PC advances from 2 to 3.*

**Interpreting the timing diagram:** the first `LDI R0,7` does not complete
when its instruction word is read. During `FETCH`, the PC addresses the
word and the decoder has only prepared the register/immediate interpretation.
The subsequent `EXECUTE` period is where control enables writeback. At the
ending rising edge, R0 receives 7 and the PC advances to 1. The same order
repeats for R1. For `ADD R2,R0,R1`, the register file first presents 7 and
5, the ALU calculates 12, and the execute edge stores 12 in R2 while all
four flags become 0. This is a useful interpretation of the waveform:
`FSM_state` locates the cycle, the register write and retirement lanes show
the commit, and the PC lane shows whether fetch has advanced or will redirect.

### Clock-level behavior of branches, memory and flags

An instruction is not complete merely because combinational decode output
matches the opcode. The control FSM only asserts architectural write enables
and retirement during a successful execute period. The rising edge is the
commit point.

| Instruction sequence | Clock-by-clock interpretation |
| --- | --- |
| `LDI R0,7` | FETCH presents the instruction word and increments no state; EXECUTE selects the immediate and register-write enable. At the execute edge, R0 becomes 7, the PC advances, and one retire pulse is emitted. |
| `LD R2,[R1]` | FETCH obtains LD; EXECUTE uses R1 as the data-RAM address, selects the combinational RAM read result for write-back, and does not update flags. At the execute edge R2 is replaced and the PC advances. |
| `ST [R1],R2` | FETCH obtains ST; EXECUTE supplies R1 to `dmem_addr` and R2 to `dmem_wdata`, with `mem_we` asserted. At the execute edge RAM writes synchronously and the PC advances. |
| `CMP R0,R1` | FETCH obtains CMP; EXECUTE sends R0 and R1 to the subtract path. The result is used only for Z, N, C and V; no general register is written. At the execute edge the flags latch and the PC advances. |
| `BEQ MATCH` | FETCH obtains the branch and target; EXECUTE evaluates Z against the condition field. If Z is one, the execute edge loads the 9-bit target into the PC. If Z is zero, the PC increments. Either result retires once. |
| `OUT 0x52,R0` | FETCH obtains OUT; EXECUTE holds the port, direction and data while `io_ready` is low. No destination, PC or retirement update occurs during waits. When ready is high, the execute edge forwards the port write and retires once. |

The branch and memory examples are best read with one stable distinction:
the FETCH state chooses the next instruction word; the EXECUTE state computes
and qualifies the architectural effect; the rising clock edge commits that
effect. A waveform lane for `retire` is therefore evidence of commit, while
`imem_addr`, `FSM_state`, register write, memory write and I/O ready show
which action is being performed.

The same commit rule applies to other instructions, but the selected data
path and enables differ:

| Class / example | What is prepared during `FETCH` | What happens in `EXECUTE` when it commits | PC / retirement effect |
| --- | --- | --- | --- |
| `LDI R0,7` | Instruction and `imm8` are decoded; immediate is available to write-back. | `rf_we=1`, `wb_sel=imm8`; register file writes `R0=0x07` on the rising edge. | PC increments; one retire pulse. |
| `ADD R2,R0,R1` | Register-file read ports provide operands; ALU is combinational. | `rf_we=1`, `flags_we=1`, `wb_sel=ALU`; result and `{Z,N,C,V}` are committed. | PC increments; one retire pulse. |
| `LD R2,[R1]` | `R1` supplies the data-memory address; RAM read is combinational. | `wb_sel=DMEM`; destination register receives the addressed byte. `LD` does not update flags. | PC increments; one retire pulse. |
| `ST [R1],R2` | Register-file read ports provide address and store data. | `mem_we=1`; data RAM writes `R2` at address `R1` on the rising edge. | PC increments; one retire pulse. |
| `CMP R0,R1` / branch | ALU subtracts the operands and flags are available to branch logic. | `CMP` updates flags but not a general register. `Bcc` tests the selected flag without changing it. | `CMP` increments PC; a taken branch loads `addr9`, otherwise PC increments. |
| `IN R2,0x00` / `OUT 0x02,R2` | Port, direction, and output byte are decoded/routed. | I/O request remains asserted in `EXECUTE`; when ready, `IN` writes I/O read data to `R2`, or `OUT` is accepted by the selected port. | PC increments only on completion; a wait holds the same instruction and does not retire. |
| `HLT` | Opcode `0xF` is decoded. | It retires once and changes the FSM to `HALT`; no PC increment is enabled. | PC holds; no further instructions retire until reset. |

This organization is multi-cycle but not pipelined: only one instruction
occupies the control FSM at a time. There is no 1-stage-to-3-stage pipeline
transformation in this implementation, so pipeline hazard/forwarding claims
from other designs do not apply.

### Timing diagram: an I/O request with wait states

![Multi-cycle timing diagram showing the CPU holding an I/O request until ready](report/images/io-wait-timing.svg)

*Figure 8 — While `io_ready=0`, the FSM remains in `EXECUTE` and the current
instruction/request are held. In the illustrated `OUT` at PC `0x03`, four
execute periods are shown: the first three have `io_ready=0` and no
retirement; the fourth has `io_ready=1` and commits once. The following
`FETCH` uses PC `0x04`. The exact number of wait cycles depends on the
addressed peripheral.*

**Why the wait lanes do not retire:** a peripheral is not considered complete
simply because the CPU asserted `io_wr`. The I/O bus keeps the port address,
direction and write data stable while `io_ready` is low. The control FSM
therefore suppresses register/PC update and `retire` for those cycles. The
ready edge does not add a separate architectural instruction: it completes
the already-held `OUT`, so only that execute edge accepts the LED/data value
and advances from PC `0x03` to the next fetch address.

### 9.1 Real GTKWave waveform evidence

The Icarus Verilog runs write VCD files and the dashboard creates GTKWave
savefiles for the selected CPU/SPI signals. A GTKWave trace should be read
from left to right: `Clock` marks processor periods; `PC` identifies the
current instruction address; `FSM_state` shows `FETCH`, `EXECUTE`, or
`HALT`; `Retire` pulses only when the current instruction commits. ALU,
register, memory, and I/O lanes show the corresponding data path.

The examples below are real GTKWave captures from the project.

#### W1 — Addition

![GTKWave capture for the addition example](report/images/gtkwave-addition.png)

*Figure W1 — Addition example. Follow `PC` from `0x00` to `0x04`, while
`FSM_state` alternates between `FETCH` and `EXECUTE`. `Retire` pulses once
for each completed instruction. The ALU result lane shows `0x0C`, and the
register-write lane shows `R2` receiving that value before the LED output.*

#### W2 — Carry and overflow

![GTKWave capture for carry and overflow flags](report/images/gtkwave-carry-overflow.png)

*Figure W2 — Carry-and-overflow example. The `ALU_A`, `ALU_B`, and
`ALU_result` lanes show the edge-case operands and result. `alu_flags`
changes at the same commit edge, which allows the reader to correlate the
carry/overflow bits with the arithmetic operation that produced them.*

#### W3 — Equal branch

![GTKWave capture for the equal-branch example](report/images/gtkwave-equal-branch.png)

*Figure W3 — Equal-branch example. Begin at the `clk` lane and read
left-to-right: `imem_addr` identifies which instruction is active,
`imem_data` identifies the fetched instruction encoding, and `state`
alternates through fetch/execute activity. `Retire` identifies commit
events. For this program, `CMP R0,R1` creates an equal (Z=1) result;
the subsequent taken `BEQ` should change the following instruction address
to the `MATCH` target instead of executing the fall-through `0xEE` load.
Correlate `imem_addr`, instruction data, FSM state, and retirement lanes:
the branch is not necessarily a separately labeled waveform lane.*

#### W4 — Memory store/load

![GTKWave capture for memory store/load](report/images/gtkwave-memory-store-load.png)

*Figure W4 — Memory store/load example. `mem_we` identifies the store
cycle, `dmem_addr` identifies the address, and `dmem_wdata` shows the byte
written. Later, `dmem_rdata` shows the value returned to the register file.*

#### W5 — SPI one-byte exchange

![GTKWave capture for SPI one-byte exchange](report/images/gtkwave-spi-one-byte.png)

*Figure W5 — SPI one-byte exchange. `CS_n` drops for the frame; `SCLK`
provides the Mode 0 clock; MOSI carries `0xA6` most-significant bit first;
and MISO supplies the configured simulated reply `0x5A`. The I/O and status
lanes connect the CPU request to the serial frame.*

#### W6 — SPI clock change

![GTKWave capture for SPI clock change](report/images/gtkwave-spi-clock-change.png)

*Figure W6 — SPI clock-change example. Two frames are visible. The first
uses divider `0`; the second uses divider `3`, producing a longer SCLK
half-period. The CPU/I/O lanes show the software writes that select each
divider and launch each transfer.*

**Reading the SPI captures as evidence:** `CS_n` falling is the beginning of
an active frame, not the first CPU write. The CPU write loads the transmit
register and starts the master; the divider and bit counter then generate
SCLK edges. MOSI changes on the part of the clock cycle selected by Mode 0,
while MISO is sampled as SCLK rises. `busy` explains why a second transfer
cannot be accepted immediately, and `RX-valid` explains why the software
polling loop waits before reading `0x53`. After `0x53` is read, `RX-valid`
may clear and the master is ready for the next software-controlled transfer.

## 10. Reported bugs and resolutions

| Observed issue | Root cause | Resolution |
| --- | --- | --- |
| ALU testbench did not compile in the selected Icarus Verilog mode. | The testbench selected a bit directly from a function-call result. | Store the function result in a temporary vector, then select the bit. |
| RTL conformance generated an empty trace despite successful compilation. | The runner relied on hierarchical parameter overrides for image/trace paths that did not take effect as intended. | Stage each program as `program.hex` in its isolated test working directory. |
| A generated not-taken branch test could fall into the failure path. | Taken and not-taken cases shared an incorrect control-flow template. | Separate the paths so a wrongly taken branch reaches an explicit failure marker. |
| PC-wrap test halted before reaching address `0x1FF`. | Padding counted a comment as an instruction even though comments are ignored by the assembler. | Pad based on actual assembled instruction words. |
| A multi-cycle I/O request needed stable behavior during peripheral delay. | The CPU and I/O bus must agree on when an instruction is ready to commit. | Keep the request active through the wait and assert retirement only when ready. |

The first four entries are documented in [`doc/bug_log.md`](doc/bug_log.md).
Repair durations were not measured and are not invented here.

## 11. Testbench design strategy

Verification combines focused module checks with whole-program checks:

1. **Unit benches:** test a module's reset, combinational behavior, state
   updates, and boundary conditions.
2. **CPU/top integration benches:** exercise instruction flow, architectural
   state updates, retirement, and board-level output behavior.
3. **SPI benches:** check divider timing, Mode 0 edges, MSB-first order,
   status, backpressure, received data, and RX-valid clearing.
4. **Conformance regressions:** assemble programs, generate reference traces,
   run the RTL harness, and compare the retirement traces.
5. **Dashboard tests:** validate API routes, supplied examples, simulator
   outputs, configurable SPI response handling, and waveform results.
6. **Lint:** check both baseline and SPI-enabled top-level RTL hierarchies.

#### Verification objective

The verification strategy uses three levels of evidence. Unit benches check
the behavior of individual RTL boundaries; CPU/top benches check interaction
between modules; conformance and dashboard runs compare complete programs,
retirement traces and peripheral behavior. This is stronger than checking only
a final LED or register value because an early wrong PC, flags update or memory
write can be identified from the trace at the exact instruction.

The local conformance runner is useful for trace-level regression. The
assembler, Python reference simulator and RTL receive the same source program,
then retirement events are compared. Shared instruction assumptions are
therefore checked consistently, while independent testbench sources remain
valuable for cross-checking the published ISA interpretation.

### Testbench scope and claim limits

The unit-test runner discovers every `tb_*.v` file except the conformance
harness `tb_dsd8.v`; that harness is executed separately by
`run_conformance.py`. The 13/13 result therefore means that 13 discovered
bench files completed successfully, not that every RTL module or every
possible input combination was exhaustively proven.

| Bench file | What it checks |
| --- | --- |
| `tb_alu_example.v` | Eight operations, directed vectors, and 10,000 seeded operand pairs against independent Verilog reference functions. |
| `tb_control_unit.v` | Fetch/execute/halt state behavior and control enables. |
| `tb_data_memory.v` | Addressed read/write behavior and memory edges. |
| `tb_dsd8_cpu.v` | CPU datapath/control integration and retirement behavior. |
| `tb_dsd8_top.v` | Baseline top-level integration and board-facing behavior. |
| `tb_flags_reg.v` | Flag reset, hold, and write behavior. |
| `tb_instr_decoder.v` | All 65,536 instruction words and field extraction/overlap. |
| `tb_instr_memory.v` | Instruction-ROM addressing and image-read behavior. |
| `tb_io_bus.v` | Port decode, read-data selection, ready routing, and unmapped-port completion. |
| `tb_prog_counter.v` | Reset, hold, increment, target load, and wrap behavior. |
| `tb_register_file.v` | Reset, all register writes/reads, both read ports, and write-enable behavior. |
| `tb_spi_master.v` | Divider, Mode 0 edges, MSB-first order, status, bounded backpressure, RX data, RX-valid clearing, and reset during a frame. |
| `tb_spi_top.v` | Processor-to-SPI wrapper path with a simulated slave response. |

The conformance runner uses the local Python assembler and reference
simulator to generate expected retirement traces. It is strong for
cross-module trace comparison, but the reference and RTL share some
instruction-format assumptions. Official instructor traces or another
team's testbench would be independent evidence and are not present here.

### Selected coverage evidence

- The instruction decoder bench checks all **65,536** possible 16-bit words
  and their field slices.
- The ALU bench checks directed vectors and **10,000 seeded operand pairs**
  over eight operations (**80,000 operation checks**).
- The PC tests cover reset, hold, increment, target load, and wrap at
  `0x1FF`.
- Assembly cases exercise loads/stores, arithmetic/flags, branches, loops,
  board I/O, unmapped ports, wait states, and longer programs.
- SPI checks cover serial edge behavior and the memory-mapped processor path.

These are simulation checks; they do not constitute formal verification.
The detailed test plan and risk notes are in
[`doc/verification_report.md`](doc/verification_report.md).

## 12. Results on our testbenches

| Command/check | Result | What it establishes |
| --- | ---: | --- |
| `python scripts/run_unit_tests.py` | **13 / 13 passed** | Every discovered `tb_*.v` file except the separate `tb_dsd8.v` conformance harness passed. |
| `python scripts/run_conformance.py` | **45 / 45 passed** | Locally authored assembly programs matched the reference retirement traces. |
| `python -m unittest dashboard.test_server` | **12 / 12 passed** | Dashboard API, examples, RTL simulation paths, SPI reply/frame handling, and waveform-related checks passed. |
| `make lint` | **Clean** | Verilator lint completed for the baseline and SPI-enabled tops with no warnings. |

The 45 programs include 40 locally authored T01–T40-style cases, two worked
examples, and three smoke programs. These are our local regressions, not the
official course test binaries or golden traces.

## 13. Independent verification and FPGA integration

### 13.1 Independent verification plan

The repository's conformance suite is a strong local regression mechanism,
but independent verification remains a natural next stage. An official
instructor suite or partner testbench can check the DSD-8 interpretation from
a separate source. Independent runs should record the simulator, RTL revision,
instruction image, test source and pass/fail trace so that final results are
reproducible.

The independent verification sequence should cover:

1. The complete frozen ISA, including branch conditions and carry conventions.
2. The 512-word PC wrap boundary and target-load behavior.
3. Register and data-RAM interactions for load/store and writeback.
4. I/O ready behavior with unmapped ports and delayed responders.
5. SPI divider timing, status, MSB-first order, RX-valid clearing and reset.
6. Board-level reset, clock, pin and memory behavior after FPGA integration.

This separates local reference-model agreement from independent testbench
agreement and target-device validation.

### 13.2 FPGA integration roadmap

The verified RTL can be extended to an Artix-7 board demonstration by
preserving the processor interface and adding target-specific constraints.
This is the recommended order for a reproducible board demonstration:

1. **Identify the exact board and FPGA part.** Record the board model, Artix-7
   device/part number, oscillator frequency and available I/O voltage levels.
   Obtain the correct board master constraints or package pinout before editing
   the design.
2. **Create separate Vivado projects or configurations.** Add all files under
   `rtl/` and select `dsd8_top` for the baseline or `dsd8_spi_top` for the
   SPI-enabled configuration. Do not select both as alternative tops at once.
3. **Stage the instruction image.** Place the intended compiled hex image at
   the filename or parameter location expected by `instr_memory.v`.
   Confirm that every instruction address used by the program exists in the
   512-word ROM image.
4. **Add board constraints.** Create an `.xdc` file for the oscillator input,
   active-low reset, switches, buttons, LEDs, seven-segment pins and optional
   SPI pins. Record the board pin names and voltage standards; do not guess
   package pin numbers.
5. **Run synthesis.** Check RTL elaboration, inferred memories and module
   hierarchy. Resolve warnings that affect reset, clock, combinational paths or
   memory initialization before implementation.
6. **Run implementation.** Use placement and routing reports to confirm timing
   closure for the processor clock. Record LUT/register/BRAM use and WNS
   (worst negative slack) for the selected board configuration.
7. **Generate and program the bitstream.** Generate the `.bit` file, connect
   the board through JTAG/USB, select the target in Vivado Hardware Manager,
   and program the selected FPGA device.
8. **Run baseline smoke tests.** Verify reset, LED write, switch read,
   seven-segment behavior, branch, load/store and `HLT`. Compare the board
   response with the known RTL trace.
9. **Run the SPI board demonstration.** Use `dsd8_spi_top`, a suitable external
   or test slave, or a logic analyzer. Test divider `0` and divider `3`,
   transmit `0xA6`, read the reply and capture `SCLK`, `MOSI`, `MISO` and
   `CS_n`. The measured period should be explained from the actual board clock
   and divider value.
10. **Record the board evidence.** Keep the constraint file, Vivado project
   report, resource/timing summary, programming result and screenshots or
   logic-analyzer captures. Update the report only after the measured board
   result has been recorded.

## 14. Performance and cycle accounting

### What is measured and what is derived

#### Processor cycle count

The normal control sequence is `FETCH → EXECUTE → FETCH`. With no wait state,
the implemented FSM gives a two-clock minimum for one retired instruction:
one clock transfers the PC/instruction setup into execute and the next clock
commits the instruction. This is a structural result of the control sequence,
not a measurement of maximum frequency or throughput.

An `IN` or `OUT` can remain in `EXECUTE` while `io_ready` is zero. Each such
cycle is added to the instruction and program count because neither retirement
nor the PC advance occurs until readiness is signaled.

#### Addition demonstration

The addition program (`LDI R0,7`, `LDI R1,5`, `ADD R2,R0,R1`,
`OUT 0x02,R2`, `HLT`) completed in 10 processor cycles with five retirement
pulses. This run measured 2.0 cycles per retired instruction, matching the
FSM baseline. It is a program-specific result and does not establish a
general workload CPI or target-board frequency.

#### SPI frame cycle count

One SPI byte requires eight transmitted bits and eight received sample edges.
In the current divider design, a frame is approximately
`16 × (D + 1)` processor clocks at the pins: 16 clocks for `D=0` and 64 clocks
for `D=3`. Software polling, assembly instruction fetch/execute periods and
I/O `IN`/`OUT` instructions add cycles outside the pin-level frame and are not
included in that value.

For a complete program, a useful cycle metric is
`CPI = processor cycles / retired instructions`. The 10-cycle addition run
has a measured CPI of 2.0 for that program. It does not establish a general
CPI for every DSD-8 program, an FPGA CPI, or a maximum clock frequency.
Programs containing I/O waits, branches, or different instruction mixes
will have different cycle counts.

### Bottlenecks and future improvements

| Current limitation | Possible improvement | Trade-off |
| --- | --- | --- |
| Two-phase multi-cycle core | Pipeline the datapath | Higher throughput, but adds hazards, forwarding, branch flushes, and more verification complexity |
| Software-polled SPI | Add interrupt support | Less busy-waiting, but requires CPU-visible interrupt architecture and new tests |
| One-byte RX storage | Add small TX/RX FIFOs | Supports queued frames, but requires overflow/backpressure semantics and additional RTL |
| Simulation-only memory initialization evidence | Synthesize and test on the target FPGA | Confirms actual memory mapping, reset, timing, and board behavior |
| No measured maximum clock or external-device throughput | Add timing constraints and board-level measurement | Requires the target board, pin constraints, and electrical measurements |

No measured FPGA frequency, board-level CPI, target-mapped gate count,
power, or device-specific synthesis result is claimed in this project README.

## 15. Key takeaways and team reflections

The `0xA6`/`0x5A` exchange connects the main lessons from this activity.
Software must encode the intended operation, the decoder and control unit
must preserve its meaning, the I/O bus must route it to the correct
peripheral, and the SPI controller must maintain pin timing while the CPU
waits. The returned byte is useful only if the status, readback, and
retirement trace agree.

The test work also changed how we interpret a successful build. A testbench
can compile without producing the expected trace, so the input image,
retirement events, and final state must all be inspected. Likewise, the
`io_ready` signal is part of the processor's behavior: holding a request
stable and retiring once prevents the CPU and peripheral from disagreeing
about whether a transfer completed.

The design's limits are equally instructive. A one-byte receive register
requires software polling and careful consumption; a simulation pass cannot
prove board timing or compatibility with a physical slave; and generic
Yosys cell totals cannot predict FPGA utilization. These limits suggest
concrete follow-up work: add a FIFO or interrupt only with defined
backpressure behavior, select an FPGA target before making resource claims,
and verify the electrical interface with hardware.

### Team reflections

**Ali Hyder Khan (Member A)**

My part was fetch and decode: the program counter, instruction memory and
instruction decoder. These modules look small, but every instruction depends
on them. One problem I remember is the PC wrap test, which halted before
address 0x1FF because the padding counted a comment as an instruction, while
the assembler ignores comments. The image had to be padded to 512 actual
words. I also learned that branch tests must check both paths separately,
because a not-taken branch test can hide a wrongly taken branch. If I did it
again, I would check instruction encodings and PC boundary cases by hand from
the start.

**Khan Muhammad (Member B)**

My part was the datapath: the register file, ALU and flags register. The ALU
taught me that a correct result is not enough, because carry, overflow, zero
and negative flags must also be correct for branches to work. One bug was in
the ALU unit bench, which failed to compile in Icarus Verilog 2005 mode
because a bit-select was applied directly on a function-call result. Storing
the result in a temporary vector first fixed it. Another issue was checking
the sign after a logical shift had already changed it. I learned to test
boundary values like 0x7F and 0x80, not only normal addition.

**Mohsin Ali Raza (Member C)**

My part was control, data memory, I/O and SPI integration. The hardest part
was timing: an instruction must commit only once, and IN/OUT must wait in
EXECUTE until the peripheral is ready. In the SPI master, two consecutive
transmit writes without reading the reply could stall the second OUT
indefinitely, because transmit was waiting for both not-busy and no unread
reply. The fix was to wait only for not-busy and discard the unread reply
when a new transfer starts. I learned that a peripheral protocol must be
tested with back-to-back operations, not only one clean transfer.

## 16. Dashboard, screenshots and demonstrations

The local Flask dashboard assembles source programs, invokes Icarus Verilog
on the RTL, and presents captured results. It is **not** a JavaScript CPU
emulator. The cycle slider selects a point in the recorded simulation; it
does not rerun or single-step the processor.

The workbench provides 19 core examples and six SPI examples. Its pages
include an assembly editor, run status, cycle and retirement counts, register
and flag state, instruction trace, instruction/data memory information, SPI
frame observation, and a VCD-derived waveform viewer.

Figures 9–12 document the dashboard, the addition-program execution and its
final state, and the captured SPI transfer. Read them alongside Figures 5–8:
the earlier timing diagrams explain the cycle and protocol behavior that
these run screenshots illustrate.

### Figure 9 — Dashboard

![DSD-8 Processor dashboard landing page](report/images/dashboard-home.png)

*Figure 9 — Dashboard landing page and navigation to the architecture,
workbench, execution, waveforms, memory, SPI, and verification sections.
This is the entry point to the local RTL-backed demonstration described in
Section 16.*

### Figure 10 — Assembly workbench

![Assembly workbench running the addition example in the Verilog RTL](report/images/program-workbench.png)

*Figure 10 — The workbench running the add-and-display program through the
Icarus Verilog RTL simulation path; it is not a JavaScript-only CPU model.*

### Figure 11 — Final state and cycle trace

| Final register state | Cycle-by-cycle instruction trace |
| --- | --- |
| <img src="report/images/processor-state-final.png" width="460" alt="Final register values for the addition example: R0 equals 7, R1 equals 5, and R2 equals 12"> | <img src="report/images/instruction-trace-final.png" width="460" alt="RTL instruction trace showing fetch and execute cycles for the addition program"> |

*Figure 11 — Left: final state after the addition example
(`R0=0x07`, `R1=0x05`, `R2=0x0C`). Right: captured fetch/execute timeline and
retirement events. The numerical cycle-by-cycle explanation appears in
Section 9.*

### Figure 12 — SPI exchange and pin waveform

| SPI frame observer | SPI pin waveform |
| --- | --- |
| <img src="report/images/spi-exchange.png" width="460" alt="SPI observer showing transmit byte A6, simulated receive byte 5A, and an eight-bit frame"> | <img src="report/images/spi-waveform-labeled.png" width="460" alt="Waveforms with labels for Clock, MOSI, MISO, SCLK, and active-low chip select"> |

*Figure 12 — Freshly captured RTL demonstration: the simulated slave returns
`0x5A` while the processor sends `0xA6`; the frame contains eight bits and
releases chip select at completion. These captures show the current dashboard
after local RTL runs; they are run evidence, not a physical-device capture.
Figure 6 is the protocol timing explanation; this figure is the captured run.*

The image files are in [`report/images/`](report/images/). The full
[HTML project report](report/report.html) includes further diagrams,
verification discussion, references, performance analysis, and a video
outline.

## 17. Getting started

### 17.1 Requirements

- Python 3.
- Flask, installed from `requirements.txt`.
- Icarus Verilog (`iverilog` and `vvp`) for RTL simulation and dashboard runs.
- Optional: Verilator for lint, GNU Make for convenience targets, and
  GTKWave for external waveform viewing.

### 17.2 Install and start the dashboard

From the project root:

```powershell
python -m pip install -r requirements.txt
python server.py
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000), choose an example,
and run the RTL simulation.

If GTKWave is not available on `PATH`, set its executable before starting
the server:

```powershell
$env:GTKWAVE_EXECUTABLE = "C:\Program Files\GTKWave\bin\gtkwave.exe"
```

Use the actual installation path on the computer running the dashboard.
GTKWave is optional; the dashboard waveform view uses generated VCD data.

### 17.3 Assemble and run the reference simulator

The assembler creates a `$readmemh`-format image; the Python simulator
generates a **reference** trace and final architectural state:

```powershell
New-Item -ItemType Directory -Force build | Out-Null
python tools\dsd8asm.py dashboard\examples\addition.asm -o build\addition.hex --listing build\addition.lst
python tools\dsd8sim.py build\addition.hex --trace build\addition.trace --state-out build\addition-state.json
```

This command runs the Python reference model, not the Verilog RTL. Use the
conformance runner or the dashboard for RTL execution.

### 17.4 Run verification

```powershell
python scripts\run_unit_tests.py
python scripts\run_conformance.py
python -m unittest dashboard.test_server
```

Lint both top-level configurations with:

```text
make lint
```

The Makefile also provides `make test`, `make conformance`, and `make all`.
On Windows, the lint script requires a POSIX-compatible shell such as Git
Bash or WSL, along with Verilator.

## 18. Repository layout

```text
rtl/                   Processor datapath, control, memories, I/O and SPI RTL
tb/                    Self-checking module and integration testbenches
sim/                   Simulation peripheral models
tools/                 DSD-8 assembler and Python reference simulator
tests/conformance/     Worked examples, smoke programs and local regressions
scripts/               Test runners, lint script and development helpers
dashboard/             Flask API, browser UI, examples and dashboard tests
doc/                   Design, verification, SPI and bug-log documents
report/                HTML project report and dashboard evidence images
server.py              Local dashboard entry point
requirements.txt       Python dependencies
Makefile               lint, test, conformance and combined targets
CONTRIBUTING.md        Contribution workflow
```

Useful project documents:

- [Design report](doc/design_report.md)
- [Verification report](doc/verification_report.md)
- [SPI extension notes](doc/spi.md)
- [Bug log](doc/bug_log.md)
- [HTML report](report/report.html)

## 19. References and remaining deliverables

### Technical references

- [Icarus Verilog documentation](https://steveicarus.github.io/iverilog/)
  — compiler, simulator, and VCD workflow.
- [Verilator User's Guide](https://verilator.org/guide/latest/)
  — lint and RTL analysis.
- [Yosys documentation](https://yosyshq.readthedocs.io/projects/yosys/en/latest/)
  — command and generic RTL synthesis reference used for the reported
  `synth -noabc` flow.
- [Flask documentation](https://flask.palletsprojects.com/en/stable/)
  — local dashboard web framework.
- [Visual Studio Code documentation](https://code.visualstudio.com/docs)
  — editor and workspace tooling.
- [GTKWave project page](https://gtkwave.sourceforge.net/)
  — digital waveform viewer.
- Course kickoff, DSD-8 processor specification, and architecture/toolchain
  guide — course-provided project requirements; these files were kept outside
  this source folder and are not included in the repository.

### Team video

- [DSD-8 project video — Google Drive](https://drive.google.com/file/d/1UvamaYV9jrt6qF0lh_eKvfHXEpBqTDwd/view?usp=sharing)

### Project report webpage

- [DSD-8 Circuit Crafters Report — GitHub Pages](https://kmabro.github.io/DSD8-Circuit-Crafters-Report/)
- [Local HTML report](report/report.html)
