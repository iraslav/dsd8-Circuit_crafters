# DSD-8 Processor — Circuit Crafters · Dashboard ("DSD-8 Studio" is the interface name) — how to run

## 1. What you need (already present on the development machine)

- Python 3.14 with `numpy`, `scipy`, `fastapi`, `uvicorn`
- Icarus Verilog (`iverilog` + `vvp`) on PATH
- Node/npm (only needed to rebuild the frontend; a built copy ships in `frontend/dist`)

## 2. Start the studio

```
cd dashboard/backend
python -m uvicorn main:app --port 8010
```

Open **http://127.0.0.1:8010** — the dashboard serves the built React app
plus the API from the same process.

## 3. What each section shows (all values are from real simulation)

| Section | Content | Data source |
|---|---|---|
| Overview | state, cycle count, retired, PC, current instruction, CPI-so-far, flags, LEDs, stall count; golden-vs-RTL cross-check | `/api/load` (dsd8sim.py) + `/api/sim` (iverilog) |
| Architecture | live block diagram with per-cycle signal values and active-path highlighting | per-cycle log from `sim/tb_dashboard.v` |
| Program & Memory | assembler listing with live PC highlight, register file, flags, DMEM content + write history | tools/dsd8asm.py + RTL run |
| Cycle Explorer | step cycle / step instruction / run / pause / reset, speed control, digital waveform (pc, retire, stall, io_rd/wr, halted) | per-cycle log |
| Module Inspector | one card per RTL module: actual inputs, outputs and internal state that cycle | per-cycle log + retire replay |
| Performance | total cycles, retired, CPI, stall cycles, simulated time, instruction mix, per-opcode average cycles | computed from simulation events |
| Verification | live re-runs of `run_unit_tests.py` + `run_conformance.py`, ALU coverage evidence, bug-log counts | the repository's own scripts |
| Digital Filter Studio | the tunable digital filter (software feature): presets/CSV, butter/cheby/ellip/bessel × LP/HP/BP/BS, order/cutoff/fs, frequency response, FFT, coefficients, measured attenuation + processing time | scipy (dashboard/backend/dsp.py) |

## 4. Rebuild the frontend (only if you change it)

```
cd dashboard/frontend
npm install
npm run build        # outputs to dashboard/frontend/dist (served by FastAPI)
```

## 5. Everything else, without the dashboard

```
python scripts/run_unit_tests.py     # 11 unit testbenches (R24/R25)
python scripts/run_conformance.py    # golden-trace conformance
python scripts/run_demo.py           # the four integration demos
verilator --lint-only -Wall --top-module dsd8_top rtl/*.v tb/alu.v tb/flags_reg.v tb/register_file.v
verilator --lint-only -Wall --top-module dsd8_cpu rtl/*.v tb/alu.v tb/flags_reg.v tb/register_file.v
```

(`make lint/test/conformance` work on Linux/CI; on this Windows machine
`make` is not installed and `python3` is a Store stub — use `python`.)

## 6. Data-provenance note

`sim/tb_dashboard.v` is the dashboard's own instrumentation harness — it is
NOT the frozen grading harness (`tb/tb_dsd8.v`, untouched). It re-runs the
real RTL from cycle 0 for each request and emits one line per cycle; the
backend replays the retire stream for architectural register values (R14
semantics preserved). No dashboard value is fabricated.
