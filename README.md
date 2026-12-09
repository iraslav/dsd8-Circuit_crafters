# DSD-8 Processor

An eight-bit, multi-cycle processor implemented in Verilog, with an assembler,
reference simulator, self-checking testbenches, a local RTL-backed browser
dashboard, and a memory-mapped SPI master add-on.

The dashboard compiles and runs the Verilog design with Icarus Verilog. It is
an interface for exploring real simulation results, not a JavaScript processor
emulator and not a connection to a physical FPGA.

**Team:** Khan Muhammad, Ali Hyder Khan, and Mohsin Ali Raza.

![DSD-8 Processor dashboard](report/images/dashboard-home.png)

## Contents

- [Project at a glance](#project-at-a-glance)
- [Features](#features)
- [Architecture](#architecture)
- [Module-by-module design](#module-by-module-design)
- [Instruction encoding and branch conditions](#instruction-encoding-and-branch-conditions)
- [Memory and I/O map](#memory-and-io-map)
- [Worked processor example](#worked-processor-example)
- [SPI add-on](#spi-add-on)
- [SPI assembly example](#spi-assembly-example)
- [Dashboard and screenshots](#dashboard-and-screenshots)
- [Repository map](#repository-map)
- [Requirements and setup](#requirements-and-setup)
- [Run the dashboard](#run-the-dashboard)
- [Assemble and inspect a program from the command line](#assemble-and-inspect-a-program-from-the-command-line)
- [Build and verification](#build-and-verification)
- [Verification coverage](#verification-coverage)
- [Development and debugging approach](#development-and-debugging-approach)
- [Performance and improvement opportunities](#performance-and-improvement-opportunities)
- [Troubleshooting](#troubleshooting)
- [Key takeaways](#key-takeaways)
- [Results and limitations](#results-and-limitations)
- [Team and project documents](#team-and-project-documents)
- [References](#references)

## Project at a glance

DSD-8 follows the course processor specification and keeps the required
processor module interfaces. The core uses a small control finite-state
machine (FSM) to fetch, execute, and retire instructions over multiple clock
cycles. Its I/O bus connects the processor to board-style inputs and outputs,
simulation peripherals, and—when enabled—the SPI master.

The SPI feature is a separate add-on. `dsd8_spi_top` enables it and exposes
the serial pins; the original `dsd8_top` remains available with its baseline
interface unchanged.

| Area | Implementation |
| --- | --- |
| Processor | 8-bit datapath, eight general-purpose registers, 9-bit program counter |
| Instruction memory | 512 words × 16 bits |
| Data memory | 256 bytes |
| Control | `FETCH`, `EXECUTE`, and `HALT` states |
| Status flags | Zero (`Z`), negative (`N`), carry (`C`), overflow (`V`) |
| I/O | Memory-mapped ports with a ready handshake for wait states |
| SPI | Single-slave, full-duplex, 8-bit, Mode 0, MSB first |
| Toolchain | Verilog, Icarus Verilog, Python assembler/reference simulator, Flask dashboard |

## Features

- Processor RTL split into modules for the program counter, instruction
  memory/decoder, register file, ALU, flags, data memory, control unit, CPU,
  I/O bus, and system wrappers.
- Sixteen instruction opcodes covering immediate loads, memory access,
  arithmetic and logic, shifts, comparisons, control flow, I/O, and halt.
- A Python assembler and reference simulator for developing and checking
  assembly programs.
- Self-checking module and integration testbenches, plus an assembly
  conformance runner that compares retired-instruction traces.
- A browser dashboard with an assembly workbench, example programs,
  execution trace, processor state, memory views, SPI observer, and
  VCD-derived waveform viewer.
- Six SPI examples, from a one-byte exchange to multi-byte transfers,
  response checking, and changing the clock divider.
- Optional GTKWave launch for inspecting generated VCD files.

## Architecture

The normal instruction flow is:

1. The program counter addresses the instruction memory.
2. The decoder exposes the instruction fields to the control unit and datapath.
3. The FSM enters `EXECUTE`; the register file, ALU, memory, or I/O bus perform
   the operation.
4. On a successful execute cycle, the instruction retires and architectural
   state updates. If an I/O peripheral is not ready, the CPU holds the current
   instruction in `EXECUTE` until the request can complete.
5. `HLT` transitions the processor into its halted state.

```mermaid
flowchart LR
    PC["Program counter<br/>9-bit"] --> IM["Instruction memory<br/>512 × 16"]
    IM --> DEC["Instruction decoder"]
    DEC --> CTRL["Control FSM<br/>FETCH / EXECUTE / HALT"]
    DEC --> RF["Register file<br/>8 × 8"]
    RF --> ALU["ALU and flags<br/>Z / N / C / V"]
    ALU --> RF
    RF --> DM["Data memory<br/>256 × 8"]
    CTRL --> RF
    CTRL --> DM
    CTRL --> BUS["Memory-mapped I/O bus<br/>ready handshake"]
    BUS --> BOARD["Switches, buttons,<br/>LEDs, display"]
    BUS --> PERIPH["Simulation peripherals"]
    BUS --> SPI["SPI master"]
    SPI --> PINS["SCLK / MOSI / MISO / CS_n"]
```

The core has a two-phase `FETCH`/`EXECUTE` loop for ordinary instructions,
followed by `HALT` when the halt instruction retires. This gives a two-core-
clock baseline for a typical instruction when no peripheral wait is needed.
I/O instructions can take longer because the CPU waits for `io_ready`.

![Illustrative processor timing for an I/O request held through wait cycles](report/images/io-wait-timing.svg)

*Figure: while `io_ready` is low, the current instruction and I/O request stay
active; the instruction retires once when the peripheral becomes ready.*

![DSD-8 processor and SPI add-on architecture](report/images/processor-architecture.svg)

*Figure: the PC and instruction memory feed the decoder and control/datapath;
the I/O bus routes peripheral requests, including SPI.*

## Module-by-module design

The design is divided into small modules so each datapath function can be
tested before full-system integration.

| Module | Responsibility |
| --- | --- |
| `prog_counter` | Holds the current 9-bit instruction address; resets, increments, holds, or loads a jump/branch target under control signals. |
| `instr_memory` | Supplies one 16-bit instruction word from a 512-word image loaded with `$readmemh`. |
| `instr_decoder` | Combinationally extracts opcode, register, immediate, branch, port, and direction fields from the instruction. It exposes overlapping fields without interpreting the opcode. |
| `register_file` | Stores eight 8-bit general-purpose registers; provides two combinational reads and one synchronous write. |
| `alu` | Performs arithmetic, logic, comparisons, and shifts; computes the `Z`, `N`, `C`, and `V` result flags. |
| `flags_reg` | Holds the architectural flags and updates them only for flag-setting instructions. |
| `data_memory` | Provides 256 bytes of data storage with combinational reads and synchronous writes. It is initialized to zero for simulation. |
| `control_unit` | Runs the `FETCH` / `EXECUTE` / `HALT` FSM and asserts commit, write, branch, and I/O controls. It holds an I/O instruction when its target is not ready. |
| `dsd8_cpu` | Connects the decoder, register file, ALU, flags, PC, data memory, writeback, and CPU-facing I/O signals; exposes instruction-retirement information for tests and traces. |
| `io_bus` | Decodes board and peripheral ports, routes reads and writes, and combines peripheral readiness into the CPU's `io_ready` handshake. |
| `dsd8_system` | Integrates the CPU, instruction memory, I/O bus, board I/O, display, simulation peripherals, and optional SPI generation. |
| `spi_master` | Implements the SPI register interface, clock divider, transmit/receive shifting, status, and serial pins. |
| `dsd8_top` / `dsd8_spi_top` | Provide the baseline wrapper and the separate wrapper that enables and exposes SPI. |

The `dsd8_system` parameter `SPI_ENABLE` determines whether the SPI master is
instantiated. The baseline wrapper sets it to zero and holds the unused SPI
outputs at safe inactive values. The SPI wrapper sets it to one and connects
the four serial pins.

### Instruction set overview

The 16 four-bit opcodes include:

- **Data movement:** `NOP`, `LDI`, `LD`, `ST`
- **Arithmetic and logic:** `ADD`, `SUB`, `AND`, `OR`, `XOR`, `SHL`, `SHR`
- **Status and control flow:** `CMP`, `JMP`, conditional branches
- **Input/output and control:** `IN`, `OUT`, `HLT`

Arithmetic and comparison operations update the documented condition flags.
Conditional branches use those flags. The exact encodings and operand formats
are described in the course specification and reflected in the assembler.

`MOV` and `NOT` are assembler conveniences rather than extra hardware
opcodes: `MOV rd, rs` is encoded as `OR rd, rs, rs`; `NOT rd, rs, rmask` is
encoded as `XOR rd, rs, rmask`, where `rmask` must contain `0xFF`.

## Instruction encoding and branch conditions

Every instruction is one 16-bit word. The high four bits select the opcode;
the meaning of the remaining bits depends on that opcode. The decoder exposes
all fields continuously, including fields that overlap in different formats.

| Format | Fields and meaning |
| --- | --- |
| Register arithmetic, e.g. `ADD` | `opcode[15:12]`, destination `rd[11:9]`, source `rs1[8:6]`, source `rs2[5:3]` |
| Immediate load, `LDI` | `opcode[15:12]`, destination `rd[11:9]`, immediate byte `[7:0]` |
| Load/store | A data register in `[11:9]` and an address register in `[8:6]`; `LD` reads from `[Rn]`, `ST` writes to `[Rn]` |
| Jump | `opcode[15:12]` and absolute 9-bit target `[8:0]` |
| Conditional branch | `opcode 0xD`, three-bit condition `[11:9]`, and absolute target `[8:0]` |
| Memory-mapped I/O | `opcode 0xE`, data register `[11:9]`, direction bit `[8]`, port `[7:0]`; direction 0 is `IN`, 1 is `OUT` |

Branch instructions compare their condition selector with the current
architectural flags. The ALU flag vector is ordered `{Z, N, C, V}`:

| Branch | Condition |
| --- | --- |
| `BEQ` / `BNE` | `Z = 1` / `Z = 0` |
| `BCS` / `BCC` | `C = 1` / `C = 0` |
| `BMI` / `BPL` | `N = 1` / `N = 0` |
| `BVS` / `BVC` | `V = 1` / `V = 0` |

`CMP rs1, rs2` performs subtraction for flags without writing the arithmetic
result back to a general-purpose register. Arithmetic and logical operations
also update flags according to the specification; instructions such as `LDI`
and `LD` leave them unchanged.

## Memory and I/O map

Instruction memory and data memory are separate structures. The 9-bit
program counter addresses instruction words; load/store instructions use an
8-bit address into data memory. Memory-mapped I/O uses the separate 8-bit
port address supplied by `IN` or `OUT`.

| Port | Access | Device / behavior |
| --- | --- | --- |
| `0x00` | Read | Eight board switches. |
| `0x01` | Read | Five buttons in the low five bits; upper three bits read zero. |
| `0x02` | Write | Eight LED outputs. |
| `0x10` | Write | Seven-segment display value register. |
| `0x11` | Write | Seven-segment digit-enable register. |
| `0x20` | Write | Simulation UART transmit byte. |
| `0x21` | Read | Next simulation UART receive byte, or zero when none is available. |
| `0x22` | Read | Simulation UART status; bit 1 indicates receive data valid. |
| `0x30` | Read | Simulation timer count. |
| `0x31` | Write | Simulation timer control: bit 0 enables counting; bit 1 clears the count. |
| `0x40` | Read/write | Simulation `SLOW_ECHO` value; request readiness can be delayed for several cycles. |
| `0x50`–`0x53` | Read/write | SPI master registers; see [SPI add-on](#spi-add-on). |

The UART, timer, and `SLOW_ECHO` interfaces are simulation peripherals in this
project's test flow, not physical pins on the baseline board wrapper. Reads
from unmapped ports return `0x00`; writes to unmapped ports are discarded and
do not stall indefinitely.

## Worked processor example

This short program adds two immediate values and writes the result to the
LED port:

```asm
; Add 7 and 5, then display 12 on the LEDs.
LDI R0, 7
LDI R1, 5
ADD R2, R0, R1
OUT 0x02, R2
HLT
```

| Instruction | Architectural effect | Base cycles |
| --- | --- | ---: |
| `LDI R0, 7` | `R0 ← 0x07`; advance PC. | 2 |
| `LDI R1, 5` | `R1 ← 0x05`; advance PC. | 2 |
| `ADD R2, R0, R1` | `R2 ← 0x0C`; update arithmetic flags. | 2 |
| `OUT 0x02, R2` | Write `0x0C` to LEDs when the I/O bus is ready. | 2 if immediately ready |
| `HLT` | Retire the halt instruction; enter the halted state. | 2 |

The dashboard capture shows 10 captured processor cycles, five retired
instructions, and final register values `R0=0x07`, `R1=0x05`, and `R2=0x0C`.
This is a cycle-model result from RTL simulation, not an FPGA benchmark.

## SPI add-on

The SPI master is a memory-mapped peripheral connected to the existing I/O
subsystem. Assembly programs access it through normal `IN` and `OUT`
instructions; software does not manually toggle the serial pins.

### Register map

| Port | Access | Function |
| --- | --- | --- |
| `0x50` | Read/write | Clock divider; reset value is zero. Divider writes wait until the current transfer is idle. |
| `0x51` | Read | Status: bit 0 is `busy`; bit 1 is `RX-valid`; bits 7:2 read as zero. |
| `0x52` | Write | Start an eight-bit, full-duplex transfer with the written byte. |
| `0x53` | Read | Return the received byte and clear `RX-valid`. Reads without valid data return zero. |

### Pin behavior and software sequence

- **Mode 0:** SCLK idles low and the master samples MISO on rising edges.
- **MSB first:** the most-significant bit is transmitted first.
- **One byte per frame:** chip select (`CS_n`) is asserted low for the
  eight-bit transfer, then deasserted.
- **Clock rate:** each SCLK half-period is `divider + 1` processor-clock
  cycles. For divider `3`, one frame takes about 64 processor clocks at the
  SPI pins.
- **Single-byte receive buffer:** there is no FIFO. A new transmit write
  waits only while the master is busy, then clears RX-valid and discards any
  unread reply. Read `0x53` before starting the next frame to preserve it.

The software transaction is: optionally set the divider at `0x50`, write a
byte to `0x52`, poll status at `0x51` until bit 1 is set, then read the result
from `0x53`. Because SPI is full-duplex, the received byte is clocked in while
the transmitted byte is being clocked out.

The dashboard's simulated slave supplies configurable MISO data for
demonstrations. That exercises the RTL in simulation; it does not mean a
physical SPI device or FPGA has been tested.

### Included SPI programs

1. **One-byte exchange** — transmit `0xA6`, wait for `RX-valid`, and read the
   reply.
2. **Slower clock** — use divider `3` to make the waveform easier to inspect.
3. **Two transfers** — send two bytes, consuming each reply before the next
   transfer.
4. **Reply validation** — compare the received value with `0x3C` and show a
   pass/fail marker on the LEDs.
5. **Three-byte sequence** — send three bytes and read each response in turn.
6. **Clock change between transfers** — compare frames at divider values `0`
   and `3`.

### SPI assembly example

This example sends `0xA6`, waits until status bit 1 reports a received byte,
then reads that byte into `R1`:

```asm
LDI R0, 0xA6       ; transmit byte
LDI R3, 0x02       ; mask for RX-valid (status bit 1)
OUT 0x52, R0       ; start a full-duplex transfer
POLL: IN R2, 0x51  ; read SPI status
AND R2, R2, R3     ; isolate RX-valid
BEQ POLL           ; repeat while RX-valid is zero
IN R1, 0x53        ; read received byte and clear RX-valid
HLT
```

The SPI shifter runs while the CPU executes the polling loop. The status read
is immediately available; if the received byte is not ready yet, the `AND`
sets `Z=1` and `BEQ` branches back to `POLL`. Once `RX-valid` is one, the
branch falls through, and reading `0x53` consumes the single-byte result.
The demonstration dashboard supplies the MISO response; a hardware build
needs an SPI slave connected to the wrapper pins.

See [`doc/spi.md`](doc/spi.md) for additional register and verification
details.

## Dashboard and screenshots

The dashboard is served locally by Flask. It can load a supplied example or
user-written assembly, assemble it, run the actual RTL, and show results from
that run. The waveform viewer reads generated VCD data; its trace slider
selects a captured cycle for inspection.

The workbench contains **19 core examples** and the **six SPI examples** listed
above. The interface includes:

- Assembly editor and assembler output.
- Run status, halted state, cycle count, and retired-instruction count.
- Register, flag, I/O, and instruction-trace views.
- Memory transactions in the cycle trace and the **Memory** waveform preset.
- SPI observer with a simulated slave reply, the latest frame's sampled
  bits, and CPU readback.
- Signal presets and a waveform viewer; GTKWave can optionally open the VCD.

### How to read the dashboard

- **Memory access** appears in the cycle trace and the **Memory** waveform
  preset. The dashboard API still exposes the assembled image and final data
  memory for programmatic inspection.
- **Processor state** shows the architectural registers and flags at the
  selected trace cycle. Moving the cycle slider changes which captured point
  is displayed; it does not rerun or step the CPU.
- **Instruction trace** records retirement from the RTL. A typical
  non-stalling instruction appears across fetch and execute; an I/O wait can
  keep the same instruction in execute for extra cycles.
- **Waveforms** are parsed from the RTL-generated VCD for the run. Presets
  focus the displayed signals; the SPI preset shows the serial pins.
- **SPI observer** summarizes the latest byte frame from that simulation. Its
  configurable slave reply is simulation stimulus, not a physical device.
  Try **Clock change between transfers** to compare dividers 0 and 3, or
  **Reply validation** with `0x3C` / `0x5A` to show LEDs `0xA5` / `0xEE`.

### Write and run an assembly program

![Workbench running the addition example in the RTL](report/images/program-workbench.png)

### Inspect the result and instruction timing

The addition example loads `7` and `5`, adds them into `R2`, writes the result
to the LED I/O port, and halts. Its final register state shows `R2 = 0x0C`.
The trace shows fetch and execute cycles and instruction retirement.

| Final processor state | Cycle-by-cycle trace |
| --- | --- |
| <img src="report/images/processor-state-final.png" width="440" alt="Final registers after addition: R0 7, R1 5, R2 12"> | <img src="report/images/instruction-trace-final.png" width="440" alt="Fetch and execute trace for the addition example"> |

### Observe an SPI frame

The following captures from an earlier dashboard version show a simulated exchange of `0xA6` with a configured
reply of `0x5A`, and the corresponding pin waveforms.

| SPI transaction observer | SPI pin waveform |
| --- | --- |
| <img src="report/images/spi-exchange.png" width="440" alt="SPI observer showing transmitted A6 and received 5A"> | <img src="report/images/spi-waveform-labeled.png" width="440" alt="Labeled Clock, MOSI, MISO, SCLK, and CS_n traces"> |

The screenshots are stored in [`report/images/`](report/images/). The
standalone [project report](report/report.html) includes architecture and
timing illustrations, development notes, verification results, performance
discussion, references, and a team video checklist.

## Repository map

```text
rtl/                   Processor modules, I/O bus, SPI master, and wrappers
tb/                    Self-checking Verilog unit/integration testbenches
sim/                   Reference simulation peripheral models
tools/                 Python assembler and reference simulator
tests/conformance/     Worked examples, smoke programs, local assembly regression
scripts/               Unit-test, conformance, lint, and hook scripts
dashboard/             Flask API, browser UI, and dashboard tests
doc/                   Design, verification, SPI, and bug-log documents
report/                HTML project report and dashboard screenshots
server.py              Local dashboard server entry point
requirements.txt       Python package requirements (Flask)
Makefile               lint, test, conformance, and combined targets
```

### Key source files

- [`rtl/dsd8_cpu.v`](rtl/dsd8_cpu.v) — CPU datapath and I/O interface.
- [`rtl/control_unit.v`](rtl/control_unit.v) — multi-cycle control FSM.
- [`rtl/io_bus.v`](rtl/io_bus.v) — board/peripheral address decode and
  ready-handshake routing.
- [`rtl/spi_master.v`](rtl/spi_master.v) — SPI registers, serializer,
  deserializer, and pin timing.
- [`rtl/dsd8_spi_top.v`](rtl/dsd8_spi_top.v) — wrapper that enables and
  exposes the SPI add-on.
- [`tb/tb_dsd8.v`](tb/tb_dsd8.v) — course-style CPU conformance harness;
  preserve its specified interface when extending the RTL.
- [`tools/dsd8asm.py`](tools/dsd8asm.py) and
  [`tools/dsd8sim.py`](tools/dsd8sim.py) — assembler and reference simulator.
- [`dashboard/trace_tb.v`](dashboard/trace_tb.v) — dashboard RTL simulation
  harness and simulated SPI slave.

## Requirements and setup

### Required tools

- Python 3.
- Flask from `requirements.txt`.
- Icarus Verilog (`iverilog` and `vvp`) for RTL simulation and dashboard runs.

### Optional tools

- Verilator for RTL linting.
- GNU Make to use the convenience targets in the `Makefile`.
- GTKWave to view generated VCD files in a dedicated waveform application.

Install the Python dependency from the project root:

```powershell
python -m pip install -r requirements.txt
```

The RTL tools are separate system programs; make sure `iverilog` and `vvp` are
available on `PATH`. If using the lint target, also make `verilator` available.
On Windows, the lint script requires a shell environment that can run its
POSIX shell commands, such as Git Bash or WSL.

To let the dashboard find GTKWave when it is not on `PATH`, configure the
executable before launching the server:

```powershell
$env:GTKWAVE_EXECUTABLE = "C:\Program Files\GTKWave\bin\gtkwave.exe"
```

Use the actual installation path on your computer.

## Run the dashboard

From the project root:

```powershell
python server.py
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Choose an example or
write assembly, then run it. A successful RTL run populates the cycle trace,
processor state, memory views, SPI observer, and waveform viewer.

The dashboard requires Icarus Verilog for the RTL run. GTKWave is optional and
is used only when opening a generated waveform externally. The dashboard
retains VCD data for recent runs in its local cache; VCDs are generated
simulation artifacts, not saved CPU state.

## Assemble and inspect a program from the command line

The assembler converts an `.asm` source file into a `$readmemh`-format hex
image. The Python simulator can then produce a reference retirement trace and
final architectural state:

```powershell
New-Item -ItemType Directory -Force build | Out-Null
python tools\dsd8asm.py dashboard\examples\addition.asm -o build\addition.hex --listing build\addition.lst
python tools\dsd8sim.py build\addition.hex --trace build\addition.trace --state-out build\addition-state.json
```

The Python simulator is the **reference model**, not an RTL run. To verify the
Verilog implementation against that model, run
`python scripts/run_conformance.py` as described below, or use the dashboard,
which compiles and runs the RTL.

## Build and verification

Run the focused local checks from the project root:

```powershell
python scripts/run_unit_tests.py
python scripts/run_conformance.py
python -m unittest dashboard.test_server
```

Lint both processor wrappers with:

```text
make lint
```

The Makefile also provides `make test`, `make conformance`, and `make all`
(`lint`, unit tests, and conformance). These targets need the corresponding
external tools described above.

### Verification strategy

1. **Unit benches** check individual modules, including arithmetic, register
   storage, instruction decoding, flags, PC behavior, memories, control, and
   I/O.
2. **Integration benches** exercise the processor, baseline top, and SPI
   wrapper.
3. **Assembly conformance** assembles each case, runs the Python reference
   model and RTL harness, then compares retirement traces.
4. **Dashboard tests** check API behavior, examples, simulation outputs,
   configurable SPI response handling, and waveform signals.
5. **Lint** checks the baseline and SPI-enabled RTL hierarchies with Verilator.

### Recorded local results

The project report records these completed local runs:

| Check | Result |
| --- | ---: |
| RTL unit benches | 13 / 13 passed |
| Locally authored conformance programs | 45 / 45 passed |
| Dashboard tests | 12 / 12 passed |
| Verilator lint on baseline and SPI tops | Passed with no warnings |

The 45 conformance cases consist of 40 locally authored T01–T40-style
programs, two worked examples, and three smoke programs. They are **not** the
instructor's official test suite. See the [verification report](doc/verification_report.md)
for test coverage and known risks.

## Verification coverage

The local checks are layered so failures can be localized before relying on
long programs:

| Layer / test area | Representative checks |
| --- | --- |
| Decoder | Exhaustively checks all 65,536 possible 16-bit instruction words and the decoded field slices. |
| ALU | Directed arithmetic/logic/shift vectors plus 10,000 seeded operand pairs across eight operations (80,000 operation checks). |
| Registers and flags | Reset values, enabled writes/updates, disabled holds, both register read ports, and specified same-cycle read/write behavior. |
| PC and memories | PC reset, hold, increment, target load and wrap at `0x1FF`; data-memory initialization and boundary-address read/write behavior. |
| Control and CPU | Main opcode controls, conditional branches, instruction retirement, I/O wait behavior, and halt. |
| I/O bus | Switch/button reads, LED/display writes, peripheral forwarding, ready stalls, and unmapped-port behavior. |
| SPI master | Divider timing, Mode-0 edge behavior, bit order, busy/RX-valid status, backpressure, received data, and RX-valid clearing. |
| SPI integration | A processor program accesses the memory-mapped registers through `dsd8_spi_top` while a testbench supplies MISO data. |
| Assembly conformance | Compares instruction-retirement traces from the RTL harness against the Python reference simulator. |
| Dashboard | API and examples, simulation outputs, configurable SPI response, transfer frames, and waveform signal data. |

The ALU's seeded random checks supplement directed boundary-value tests; they
are finite simulation, not formal verification. The local reference model is
also a shared assumption: if the assembler and simulator contain the same
mistake, a trace comparison could fail to expose it. The course-provided
official T01–T40 source programs and their golden traces were not present in
this checkout.

## Development and debugging approach

The implementation was developed and verified in layers:

1. Translate the course specification into an ISA, interface, and control
   contract.
2. Implement and unit-test leaf RTL modules.
3. Integrate the datapath and FSM into the CPU and system wrappers.
4. Compare assembly-level RTL retirement traces with the reference simulator.
5. Add SPI as an optional I/O-bus peripheral without changing the baseline
   wrapper interface.
6. Connect the assembler and Icarus simulation flow to the browser dashboard.
7. Use simulation traces and VCD waveforms to inspect failures and explain
   timing.

The local bug log records concrete examples: an Icarus Verilog testbench
syntax incompatibility, a conformance runner that compiled but generated an
empty trace, branch-test control-flow mistakes, and a program-counter wrap
test padded to the wrong instruction count. See [`doc/bug_log.md`](doc/bug_log.md)
for root causes and fixes.

| Observed issue | Root cause | Resolution |
| --- | --- | --- |
| ALU testbench did not compile in the selected Icarus Verilog mode. | The testbench selected a bit directly from a function-call result. | Store the function result in a temporary vector, then select the bit. |
| RTL conformance produced an empty trace even though compilation completed. | The runner expected hierarchical parameter overrides for image and trace paths that did not take effect as intended. | Stage each program as `program.hex` in an isolated run directory, matching the harness defaults. |
| A generated not-taken branch test could reach the failure path. | The taken and not-taken test templates shared incorrect control flow. | Separate the paths so a wrongly taken branch goes to an explicit failure marker. |
| PC-wrap test halted before address `0x1FF`. | Padding counted a comment as an instruction even though the assembler ignores comments. | Pad the image by actual assembled instruction words. |

These are examples from the project's local bring-up log, not a claim that
every possible defect has been found. Repair durations were not measured.

## Key takeaways

- **Write down interfaces before parallel implementation.** Fixed module
  ports and an agreed control/retirement contract made separately tested
  modules easier to integrate.
- **A successful compile is only the first check.** The empty-trace bug
  demonstrated why verification should inspect generated outputs and compare
  meaningful behavior, not stop at an exit code.
- **Test small blocks and whole programs.** Unit benches isolate arithmetic,
  flags, storage, and handshake behavior; trace-based programs reveal faults
  that appear only across several integrated instructions.
- **Handshake timing is part of the design.** An I/O value alone does not
  prove a peripheral is correct; the request must remain stable until ready,
  and retirement must occur once.
- **Use the right evidence for each claim.** RTL simulation supports
  functional behavior for the tested cases; it cannot establish FPGA timing,
  physical pin behavior, or equivalence to an unavailable official suite.

## Performance and improvement opportunities

- **Core throughput:** the simple `FETCH` / `EXECUTE` flow requires about two
  processor clock cycles for a typical instruction when no I/O wait is
  involved. This is a cycle-count estimate from the RTL control structure,
  not a measured FPGA clock frequency.
- **Peripheral wait states:** an I/O instruction remains in `EXECUTE` while
  `io_ready` is low. The instruction's PC and request remain stable; it
  retires once when the peripheral accepts/completes the request.
- **SPI pin transfer time:** one eight-bit frame contains 16 SCLK half-periods.
  At divider `D`, the pin-level frame takes `16 × (D + 1)` processor clocks:
  16 clocks for divider `0`, 64 for divider `3`. Software polling and other
  I/O instruction overhead add to the full program's execution time.
- **Polling cost:** SPI has no interrupt or DMA path, so the example program
  spends processor cycles checking RX-valid. An interrupt-capable peripheral
  could let the CPU perform other work during a transfer, but would require
  new architectural and verification work.
- **Buffer capacity:** the SPI master has a single-byte RX buffer. A small
  FIFO would support queued or burst transfers but would add storage,
  overflow behavior, and more test cases.
- **Core throughput:** pipelining could raise instruction throughput, but
  introduces data/control hazards, forwarding, and branch-flush behavior.
  That is beyond this deliberately small multi-cycle implementation.
- **FPGA readiness:** confirm RAM initialization, constraints, clock timing,
  pin assignments, and electrical setup/hold on the actual target board
  before making hardware performance claims.

## Results and limitations

- **No official-suite claim:** the instructor's original test programs and
  golden traces were not present in the checkout. Local conformance results
  are not a substitute for them.
- **No physical-hardware claim:** simulation does not establish FPGA timing,
  board pin assignments, physical SPI setup/hold, or behavior of a real
  peripheral.
- **Reference-model risk:** conformance expected traces are produced by the
  project's Python assembler/reference simulator, so shared assumptions can
  conceal an error.
- **Memory initialization:** data RAM is initialized for simulation; the
  target FPGA's initialization behavior must be confirmed.
- **SPI polling and buffering:** software polls status, and the master has a
  single-byte RX buffer rather than a FIFO. The CPU can wait during peripheral
  accesses.
- **Video and contribution record:** the separate report identifies the
  required team video and individual task mapping as items for the team to
  complete; this README does not invent individual contributions.

## Troubleshooting

| Symptom | Likely cause | What to check |
| --- | --- | --- |
| Dashboard reports that Flask is unavailable. | Flask is not installed in the active Python environment. | From the project root, run `python -m pip install -r requirements.txt` using the same Python that will run `server.py`. |
| RTL simulation cannot find `iverilog` or `vvp`. | Icarus Verilog is not installed or its binary folder is not on `PATH`. | Confirm both commands work in the terminal before starting a dashboard run or the test suites. |
| GTKWave does not open from the dashboard. | GTKWave is optional and may not be discoverable by its command name. | Add it to `PATH` or set `GTKWAVE_EXECUTABLE` to the installed executable path before starting `server.py`. |
| `make lint` fails in Windows PowerShell. | The lint target invokes a POSIX shell script. | Run it from Git Bash or WSL with GNU Make and Verilator available. |
| Data-memory entries remain zero after the addition example. | The example writes to the LED I/O port and never executes `ST`. | Check the register/LED result; data memory is separate from memory-mapped I/O. Use a store/load example to demonstrate data RAM. |
| SPI status never reports a received byte. | The SPI example did not start, the wrong wrapper is selected, or the simulation response was not supplied. | Run an SPI example through the SPI-enabled RTL flow; confirm the transfer completes, `RX-valid` becomes 1, then read `0x53`. A real board also needs a connected slave. |
| An assembly loop does not halt. | The branch condition or program path may keep returning to the loop. | Inspect the assembled listing and cycle-by-cycle RTL trace; verify the intended flag is set before the conditional branch. |

## Team and project documents

**Project team:** Khan Muhammad, Ali Hyder Khan, and Mohsin Ali Raza.

- [HTML project report](report/report.html)
- [Design report](doc/design_report.md)
- [Verification report](doc/verification_report.md)
- [SPI extension notes](doc/spi.md)
- [Bug log](doc/bug_log.md)
- [Contribution guide](CONTRIBUTING.md)

The README describes the implementation and how to run it. The standalone
report is the longer presentation-style document, with illustrations,
screenshots, test analysis, performance estimates, references, reflection,
and the required-video checklist.

## References

The course-provided DSD-8 project kickoff, processor specification, and
architecture/toolchain guide are retained in the enclosing workspace folder,
outside this source directory. The standalone [project report](report/report.html)
lists those materials and the references used in its discussion.

- [Icarus Verilog documentation](https://steveicarus.github.io/iverilog/)
  — Verilog compiler, simulator, and VCD generation.
- [Verilator User's Guide](https://verilator.org/guide/latest/)
  — lint and RTL analysis.
- [Flask documentation](https://flask.palletsprojects.com/en/stable/)
  — local dashboard web framework.
- [Visual Studio Code documentation](https://code.visualstudio.com/docs)
  — editor and workspace tooling.
- [GTKWave project page](https://gtkwave.sourceforge.net/)
  — digital waveform viewer for VCD and related files.

ModelSim/Questa and EDA Playground are discussed in the project report as
alternative tools; they were not used to generate the recorded test results.
