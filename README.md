# DSD-8 Processor

### An 8-bit multi-cycle processor with a memory-mapped SPI master

**Digital System Design · Circuit Crafters**

**Team:** Khan Muhammad · Ali Hyder Khan · Mohsin Ali Raza

**Implementation:** Verilog RTL · Python toolchain · Flask simulation dashboard

DSD-8 is an eight-bit processor built from modular Verilog RTL. It has a
separate instruction ROM and data RAM, a three-state control FSM, an
assembler/reference simulator, self-checking testbenches, and a browser
dashboard that runs the actual RTL with Icarus Verilog.

The required hardware extension is a full-duplex SPI Mode 0 master connected
to the processor's existing memory-mapped I/O bus. Software controls it using
ordinary DSD-8 `IN` and `OUT` instructions; the original baseline
`dsd8_top` interface remains unchanged.

> **Scope:** Functional verification in this repository is simulation-based.
> The dashboard uses a simulated SPI slave; no physical FPGA or external SPI
> device is claimed as tested.

## Results at a glance

| Check or feature | Result |
| --- | --- |
| RTL unit and integration testbenches | **13 / 13 passed** |
| Local assembly conformance programs | **45 / 45 passed** |
| Dashboard API and simulation tests | **12 / 12 passed** |
| Verilator lint | **Clean on baseline and SPI-enabled top levels** |
| Addition demonstration | **10 cycles · 5 retired instructions · `R2 = 0x0C`** |
| SPI demonstration | **Mode 0 · 8-bit · MSB first · simulated reply observed** |
| Official instructor test suite / other-team benches | **Not available in this checkout** |
| Physical FPGA validation | **Not performed** |

The 45 assembly programs are locally authored tests based on the published
specification. They are not the instructor's original or official test suite.
The recorded checks were run locally; rerun them on the submission machine
before assessment.

## Contents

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
13. [Results on external testbenches](#13-results-on-external-testbenches)
14. [Performance, CPI and bottlenecks](#14-performance-cpi-and-bottlenecks)
15. [Key takeaways and lessons learned](#15-key-takeaways-and-lessons-learned)
16. [Dashboard, screenshots and demonstrations](#16-dashboard-screenshots-and-demonstrations)
17. [Getting started](#17-getting-started)
18. [Repository layout](#18-repository-layout)
19. [References and remaining deliverables](#19-references-and-remaining-deliverables)

## 1. Introduction and objectives

A processor is more than an ALU that produces the right answer. Its control
signals, state updates, memory behavior, I/O handshakes, and instruction
retirement must agree from cycle to cycle. This project therefore combines
the RTL implementation with a layered verification flow: module-level
testbenches, whole-program execution, retirement-trace comparison, lint, and
waveform inspection.

The course specification defines the instruction set and frozen module
interfaces. The implementation uses an eight-bit datapath and a multi-cycle
FSM. The additional SPI controller attaches at the I/O boundary rather than
adding new processor opcodes.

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

### System block diagram

![DSD-8 processor architecture showing the CPU datapath, I/O bus, peripherals, and SPI master](report/images/processor-architecture.svg)

*Figure 1 — The program counter and instruction ROM feed the decoder and
control/datapath. The I/O bus routes requests to board-style I/O, simulation
peripherals, and the optional SPI master.*

## 2. Team and task delegation

| Team member | Project role |
| --- | --- |
| Khan Muhammad | Team member; individual module ownership is to be confirmed by the team. |
| Ali Hyder Khan | Team member; individual module ownership is to be confirmed by the team. |
| Mohsin Ali Raza | Team member; individual module ownership is to be confirmed by the team. |

The local project files identify the three team members but do not provide a
reliable mapping from individual names to the specification's A/B/C module
groups. The table intentionally avoids attributing work without evidence.
Before submission, the team should replace the notes above with the agreed
ownership, specific contributions, and one debugging example per person.

Shared responsibilities include system integration, cross-module review,
running regressions, preparing the demonstration, and completing the report
and video deliverables.

## 3. Implementation schedule

The table below follows the course's six-week milestone sequence. It is a
**planned, course-aligned schedule**, not a timestamped history reconstructed
from project commits.

| Workstream | W11 | W12 | W13 | W14 | W15 | W16 | Evidence/status |
| --- |:---:|:---:|:---:|:---:|:---:|:---:| --- |
| Requirements and microarchitecture | ■ |  |  |  |  |  | Specification and design notes |
| Leaf RTL modules and unit tests |  | ■ |  |  |  |  | Modules and self-checking benches |
| Core and top-level integration |  | ■ | ■ |  |  |  | Baseline and SPI-enabled wrappers |
| Conformance regression and debugging |  |  | ■ | ■ | ■ |  | Local regression suite |
| SPI add-on and demonstrations |  |  | ■ | ■ | ■ | ■ | SPI RTL, tests, and six examples |
| Report, video, and oral presentation |  |  |  |  |  | ■ | Report present; team video still needs to be recorded/attached |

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
| Yosys / synthesis tools | Synthesis and target-device implementation analysis. | No synthesis result is claimed |

The tests documented here were run with Icarus Verilog, not ModelSim or EDA
Playground. Tool descriptions should not be read as claims that every listed
tool was used.

## 5. System design requirements

### 5.1 Processor organization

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
| `0x30` | Read | Simulation timer count |
| `0x31` | Write | Simulation timer enable/reset control |
| `0x40` | Read/write | Simulation `SLOW_ECHO` peripheral; can introduce wait cycles |
| `0x50`–`0x53` | Read/write | SPI master registers |

The UART, timer, and `SLOW_ECHO` are simulation models in this project; they
are not exposed as physical UART pins on the baseline board wrapper.
Unmapped reads return zero and unmapped writes are discarded without an
indefinite stall.

## 6. Additional hardware: SPI master

### 6.1 Why SPI is an I/O peripheral

The SPI controller is a memory-mapped I/O peripheral on the existing bus.
The CPU sends ordinary port requests; the I/O bus decodes the SPI address
range and forwards the request, write data, read data, and ready handshake.
If the master cannot accept a request yet, `io_ready` stays low and the CPU
waits without retiring the instruction.

`dsd8_spi_top` enables the SPI master and exposes `spi_miso`, `spi_mosi`,
`spi_sclk`, and active-low `spi_cs_n`. The baseline `dsd8_top` sets
`SPI_ENABLE=0`, keeps its original ports, and leaves SPI inactive.

### 6.2 SPI register map

| Port | Access | Meaning |
| --- | --- | --- |
| `0x50` | Read/write | Clock divider; reset default is zero. Divider writes wait while a frame is active. |
| `0x51` | Read | Status: bit 0 = busy; bit 1 = received byte valid; bits 7:2 = zero. |
| `0x52` | Write | Write one byte to start an 8-bit full-duplex frame. |
| `0x53` | Read | Return received byte; reading valid data clears `RX-valid`. No-valid reads return zero. |

### 6.3 Pin timing and software protocol

- **Mode 0:** SCLK idles low and MISO is sampled on rising SCLK edges.
- **MSB first:** the most-significant bit is transmitted first.
- **One byte per frame:** `CS_n` goes low for the eight-bit transfer and high
  when the frame completes.
- **Clock divider:** each SCLK half-period is `divider + 1` processor clocks.
  The pin-level frame therefore takes `16 × (divider + 1)` processor clocks.
- **Single-byte receive storage:** this is not a FIFO. Software must consume
  the received byte before starting another frame; a TX request waits while
  the master is busy or an earlier RX byte remains unread.

The transaction is: optionally write the divider, write a TX byte, poll
status bit 1 until `RX-valid` is set, then read the byte from `0x53`. SPI is
full-duplex: the received byte is shifted in while the transmitted byte is
shifted out.

For divider `0`, the frame occupies about 16 processor clocks at the pins.
For divider `3`, it occupies about 64 processor clocks. CPU instructions
used to poll the status register add software overhead.

### 6.4 Assembly example: one-byte exchange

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

### 6.5 SPI demonstrations

Six assembly examples are included:

1. **One-byte exchange** — transmit `0xA6`, wait for `RX-valid`, read one reply.
2. **Slower clock** — set divider `3` for an easier-to-inspect waveform.
3. **Two transfers** — read each response before starting the next transfer.
4. **Reply validation** — compare the received byte and report pass/fail on LEDs.
5. **Three-byte sequence** — send three frames and consume each response.
6. **Clock change between transfers** — compare divider `0` and divider `3`.

The SPI-specific testbenches check the master and the processor-to-SPI
integration. See [`doc/spi.md`](doc/spi.md) for additional protocol details.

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

| Module | Responsibility |
| --- | --- |
| `prog_counter` | 9-bit PC reset, hold, increment, and jump/branch target load |
| `instr_memory` | 512 × 16-bit instruction image |
| `instr_decoder` | Combinational instruction-field extraction |
| `register_file` | Eight 8-bit registers, two combinational read ports, one synchronous write port |
| `alu` | Arithmetic, logic, comparisons, shifts, and flag calculation |
| `flags_reg` | Resettable `{Z,N,C,V}` architectural flags |
| `data_memory` | 256 × 8-bit data RAM |
| `control_unit` | FSM, branch control, instruction commit, I/O wait behavior |
| `dsd8_cpu` | Datapath integration, writeback, I/O qualification, retirement fields |
| `io_bus` | Board, simulation-peripheral, and optional SPI decode plus ready routing |
| `spi_master` | SPI divider, status/data registers, transmit/receive shifting, serial pins |
| `dsd8_system` | CPU, memories, I/O, display, simulation peripherals, optional SPI instance |
| `dsd8_top` | Baseline processor wrapper with SPI disabled |
| `dsd8_spi_top` | SPI-enabled wrapper with exposed MISO/MOSI/SCLK/CS_n |

The RTL is under [`rtl/`](rtl/). The unit and integration benches are under
[`tb/`](tb/); the assembly regression suite is under
[`tests/conformance/`](tests/conformance/).

## 9. Instruction execution and timing

Ordinary instructions follow a fetch/execute cycle pair. The PC holds the
current address until the execute cycle commits. A simple addition program
demonstrates register writeback, flags, I/O, and halt:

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
measured board frequency or performance benchmark.

### Timing diagram: an I/O request with wait states

![Multi-cycle timing diagram showing the CPU holding an I/O request until ready](report/images/io-wait-timing.svg)

*Figure 2 — While `io_ready=0`, the FSM remains in `EXECUTE` and the current
instruction/request are held. When ready becomes high, the request commits
and the instruction retires once.*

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
| `python scripts/run_unit_tests.py` | **13 / 13 passed** | All discovered local Verilog unit/integration benches passed, including SPI master/top benches. |
| `python scripts/run_conformance.py` | **45 / 45 passed** | Locally authored assembly programs matched the reference retirement traces. |
| `python -m unittest dashboard.test_server` | **12 / 12 passed** | Dashboard API, examples, RTL simulation paths, SPI reply/frame handling, and waveform-related checks passed. |
| `make lint` | **Clean** | Verilator lint completed for the baseline and SPI-enabled tops with no warnings. |

The 45 programs include 40 locally authored T01–T40-style cases, two worked
examples, and three smoke programs. These are our local regressions, not the
official course test binaries or golden traces.

## 13. Results on external testbenches

No instructor-supplied official testbench package, official golden traces,
or other team's testbench was available in the checked-out project when
these results were recorded. Therefore:

- **Official instructor suite:** not run; no pass claim is made.
- **Other team's testbench:** not available; no comparison result is claimed.
- **Physical FPGA / hardware SPI:** not tested.
- **ModelSim / EDA Playground:** not used to produce the results above.

When external tests become available, run them independently and record the
tool version, test source, inputs, and result. Do not treat the local
reference-model regression as a substitute for an official suite.

## 14. Performance, CPI and bottlenecks

### Cycle-level estimates

- A typical instruction takes a `FETCH` and an `EXECUTE` cycle: a minimum
  baseline of approximately **2 processor clocks per retired instruction**
  when no I/O wait is involved.
- `IN` and `OUT` can remain in `EXECUTE` while `io_ready=0`; each wait cycle
  increases the instruction's actual cycles.
- One SPI byte requires 16 SCLK half-periods. With divider `D`, the serial
  frame takes approximately **`16 × (D + 1)` processor clocks at the pins**.
  This is 16 clocks for divider 0 and 64 clocks for divider 3, not including
  software instructions that poll and read the peripheral.
- The addition demo completes in 10 cycles for five retired instructions
  (2.0 cycles per retired instruction for that run). This is a measured
  simulation count for that specific program, not a general clock-frequency
  or hardware throughput claim.

### Bottlenecks and future improvements

| Current limitation | Possible improvement | Trade-off |
| --- | --- | --- |
| Two-phase multi-cycle core | Pipeline the datapath | Higher throughput, but adds hazards, forwarding, branch flushes, and more verification complexity |
| Software-polled SPI | Add interrupt support | Less busy-waiting, but requires CPU-visible interrupt architecture and new tests |
| One-byte RX storage | Add small TX/RX FIFOs | Supports queued frames, but requires overflow/backpressure semantics and additional RTL |
| Simulation-only memory initialization evidence | Synthesize and test on the target FPGA | Confirms actual memory mapping, reset, timing, and board behavior |
| No measured maximum clock or external-device throughput | Add timing constraints and board-level measurement | Requires the target board, pin constraints, and electrical measurements |

No measured FPGA frequency, silicon/board CPI, gate count, power, or synthesis
result is claimed in this project README.

## 15. Key takeaways and lessons learned

- **Interfaces matter:** frozen ports make parallel module work possible, but
  every block must agree on signal direction, timing, reset, and meaning.
- **A compile is not proof:** a test can compile and still produce an empty
  trace or fail to exercise its intended case.
- **Layered verification is practical:** unit tests localize leaf-module
  errors; full retirement traces reveal integration errors across PC,
  control, writeback, memory, and I/O.
- **Handshake timing is behavior:** holding a request until ready and
  retiring exactly once are part of correctness, not implementation details.
- **Waveforms need context:** the SPI clock and data lines are most useful
  when viewed alongside the transmitted/received bytes and frame boundaries.
- **State limitations honestly:** simulation cannot establish official-suite
  equivalence, FPGA timing, or physical peripheral compatibility.

For the assessed team reflection, each member should add a personal
contribution, one debugging challenge, and one lesson learned. This README
does not guess at individual experiences.

## 16. Dashboard, screenshots and demonstrations

The local Flask dashboard assembles source programs, invokes Icarus Verilog
on the RTL, and presents captured results. It is **not** a JavaScript CPU
emulator. The cycle slider selects a point in the recorded simulation; it
does not rerun or single-step the processor.

The workbench provides 19 core examples and six SPI examples. Its pages
include an assembly editor, run status, cycle and retirement counts, register
and flag state, instruction trace, instruction/data memory information, SPI
frame observation, and a VCD-derived waveform viewer.

### Figure 3 — Dashboard

![DSD-8 Processor dashboard landing page](report/images/dashboard-home.png)

*Project dashboard and navigation to the architecture, workbench, execution,
waveforms, memory, SPI, and verification sections.*

### Figure 4 — Assembly workbench

![Assembly workbench running the addition example in the Verilog RTL](report/images/program-workbench.png)

*The workbench running the add-and-display program through the RTL simulation
path.*

### Figure 5 — Final state and cycle trace

| Final register state | Cycle-by-cycle instruction trace |
| --- | --- |
| <img src="report/images/processor-state-final.png" width="460" alt="Final register values for the addition example: R0 equals 7, R1 equals 5, and R2 equals 12"> | <img src="report/images/instruction-trace-final.png" width="460" alt="RTL instruction trace showing fetch and execute cycles for the addition program"> |

*The simulation ends with `R0=0x07`, `R1=0x05`, and `R2=0x0C`. The trace
shows the captured instruction execution and retirement.*

### Figure 6 — SPI exchange and pin waveform

| SPI frame observer | SPI pin waveform |
| --- | --- |
| <img src="report/images/spi-exchange.png" width="460" alt="SPI observer showing transmit byte A6, simulated receive byte 5A, and an eight-bit frame"> | <img src="report/images/spi-waveform-labeled.png" width="460" alt="Waveforms with labels for Clock, MOSI, MISO, SCLK, and active-low chip select"> |

*The shown simulation sends `0xA6`, receives the configured simulated
response `0x5A`, clocks eight bits, and releases chip select. The captures
come from an earlier dashboard version; they illustrate the RTL run, while
the current dashboard layout may differ.*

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
- [Flask documentation](https://flask.palletsprojects.com/en/stable/)
  — local dashboard web framework.
- [Visual Studio Code documentation](https://code.visualstudio.com/docs)
  — editor and workspace tooling.
- [GTKWave project page](https://gtkwave.sourceforge.net/)
  — digital waveform viewer.
- Course kickoff, DSD-8 processor specification, and architecture/toolchain
  guide — course-provided project requirements; these files were kept outside
  this source folder and are not included in the repository.

### Required team video

The assignment requires a 5–10 minute video explaining system design and
important results. The video is not attached in this repository yet. A useful
outline is:

1. Introduce the team, processor, and project goals.
2. Walk through the architecture and one normal instruction.
3. Run the addition example and show the result and instruction trace.
4. Explain the SPI register map, polling sequence, and Mode 0 waveform.
5. Summarize the local verification results and explain their limits.
6. Have each member describe an individual contribution, challenge, and
   lesson learned.

Before final submission, add the video link/file, confirm the division of
team responsibilities, and rerun the documented tests on the submission
environment.
