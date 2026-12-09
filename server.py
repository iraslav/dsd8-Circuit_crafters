#!/usr/bin/env python3
"""Local Flask API and RTL-backed runner for the DSD-8 Studio."""

from __future__ import annotations

import csv
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from collections import OrderedDict
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, request, send_from_directory


ROOT = Path(__file__).resolve().parent
DASHBOARD = ROOT / "dashboard"
RTL = ROOT / "rtl"
TOOLS = ROOT / "tools"
SCRIPTS = ROOT / "scripts"
TB = ROOT / "tb"
BUILD = ROOT / "build" / "dashboard"
VCD_STORE = BUILD / "vcd"
TRACE_TB = DASHBOARD / "trace_tb.v"

MAX_SOURCE_CHARS = 32_000
MAX_SIM_CYCLES = 5_000
SIM_TIMEOUT_SECONDS = 40
ASSEMBLER_TIMEOUT_SECONDS = 10
VERIFY_TIMEOUT_SECONDS = 300
MAX_CACHED_RUNS = 2
VERIFY_LOCK = threading.Lock()
RUN_LOCK = threading.Lock()
RUNS: OrderedDict[str, dict[str, Any]] = OrderedDict()
# GTKWave's fit zoom changes logarithmically with the visible VCD time range.
GTKWAVE_FIT_REFERENCE_ZOOM = -14.324258
GTKWAVE_FIT_REFERENCE_END_TIME = 72_000

EXAMPLES = {
    "addition": (
        "Easy",
        "Addition",
        DASHBOARD / "examples" / "addition.asm",
    ),
    "subtraction": (
        "Easy",
        "Subtraction",
        DASHBOARD / "examples" / "subtraction.asm",
    ),
    "and-operation": (
        "Easy",
        "AND operation",
        DASHBOARD / "examples" / "and_operation.asm",
    ),
    "or-operation": (
        "Easy",
        "OR operation",
        DASHBOARD / "examples" / "or_operation.asm",
    ),
    "memory-store-load": (
        "Easy",
        "Memory store/load",
        DASHBOARD / "examples" / "memory_store_load.asm",
    ),
    "add-subtract": (
        "Easy",
        "Addition and subtraction",
        DASHBOARD / "examples" / "add_subtract.asm",
    ),
    "branch-equal": (
        "Easy",
        "Equal branch",
        DASHBOARD / "examples" / "branch_equal.asm",
    ),
    "arithmetic-flags": (
        "Easy",
        "Carry and overflow flags",
        ROOT / "tests" / "conformance" / "T15_add_carry_and_overflow_edges.asm",
    ),
    "logical-operations": (
        "Easy",
        "Logic operations",
        ROOT / "tests" / "conformance" / "T18_logic_flag_clearing.asm",
    ),
    "memory-roundtrip": (
        "Easy",
        "Memory boundaries",
        ROOT / "tests" / "conformance" / "T10_store_load_edge_addresses.asm",
    ),
    "shift-operations": (
        "Medium",
        "Shift operations",
        ROOT / "tests" / "conformance" / "T19_shift_carry_edges.asm",
    ),
    "counter-loop": (
        "Medium",
        "Counter loop",
        ROOT / "tests" / "conformance" / "T30_loop_exactly_256_times.asm",
    ),
    "memory-boundaries": (
        "Medium",
        "Register-indirect memory",
        ROOT / "tests" / "conformance" / "T11_memory_address_is_register_value.asm",
    ),
    "board-io": (
        "Medium",
        "Board I/O",
        ROOT / "tests" / "conformance" / "T31_board_io.asm",
    ),
    "slow-echo": (
        "Medium",
        "Peripheral handshake",
        ROOT / "tests" / "conformance" / "T34_slow_echo_handshake.asm",
    ),
    "multiply-leds": (
        "Medium",
        "Multiplication",
        ROOT / "tests" / "conformance" / "T36_multiply.asm",
    ),
    "population-count": (
        "Hard",
        "Population count",
        ROOT / "tests" / "conformance" / "T37_population_count.asm",
    ),
    "compare-branches": (
        "Hard",
        "Conditional branches",
        ROOT / "tests" / "conformance" / "T24_all_conditional_branches_taken.asm",
    ),
    "bubble-sort": (
        "Hard",
        "Bubble sort",
        DASHBOARD / "examples" / "bubble_sort_ascending.asm",
    ),
    "spi-integration": (
        "Easy",
        "SPI One-byte exchange",
        TB / "spi_integration.asm",
    ),
    "spi-slow-clock": (
        "Medium",
        "SPI Slower clock",
        DASHBOARD / "examples" / "spi_slow_clock.asm",
    ),
    "spi-two-transfers": (
        "Hard",
        "SPI Two transfers",
        DASHBOARD / "examples" / "spi_two_transfers.asm",
    ),
    "spi-reply-check": (
        "Hard",
        "SPI Reply validation",
        DASHBOARD / "examples" / "spi_reply_check.asm",
    ),
    "spi-three-byte": (
        "Hard",
        "SPI Three-byte sequence",
        DASHBOARD / "examples" / "spi_three_byte.asm",
    ),
    "spi-clock-change": (
        "Hard",
        "SPI Clock change between transfers",
        DASHBOARD / "examples" / "spi_clock_change.asm",
    ),
}

DOCS = {
    "overview": ("Project overview", ROOT / "README.md"),
    "design": ("Design report", ROOT / "doc" / "design_report.md"),
    "verification": ("Verification report", ROOT / "doc" / "verification_report.md"),
    "spi": ("SPI register map", ROOT / "doc" / "spi.md"),
}

OPCODES = {
    0x0: "NOP", 0x1: "LDI", 0x2: "LD", 0x3: "ST",
    0x4: "ADD", 0x5: "SUB", 0x6: "AND", 0x7: "OR",
    0x8: "XOR", 0x9: "SHL", 0xA: "SHR", 0xB: "CMP",
    0xC: "JMP", 0xD: "BR", 0xE: "IO", 0xF: "HLT",
}
BRANCH_NAMES = ("BEQ", "BNE", "BCS", "BCC", "BMI", "BPL", "BVS", "BVC")

VCD_SIGNALS = {
    "Clock": "dashboard_tb.dut.clk",
    "Reset_n": "dashboard_tb.dut.rst_n",
    "PC": "dashboard_tb.dut.imem_addr",
    "Instruction": "dashboard_tb.dut.imem_data",
    "FSM_state": "dashboard_tb.dut.cpu.control.state",
    "Retire": "dashboard_tb.dut.cpu.retire",
    "Halted": "dashboard_tb.dut.halted",
    "ALU_A": "dashboard_tb.dut.cpu.alu_inst.a",
    "ALU_B": "dashboard_tb.dut.cpu.alu_inst.b",
    "ALU_result": "dashboard_tb.dut.cpu.alu_inst.result",
    "ALU_flags": "dashboard_tb.dut.cpu.alu_flags",
    "Flags": "dashboard_tb.dut.cpu.flags_out",
    "Register_write_enable": "dashboard_tb.dut.cpu.rf_we",
    "Register_write_address": "dashboard_tb.dut.cpu.rd",
    "Register_write_data": "dashboard_tb.dut.cpu.rf_wd",
    "Memory_write_enable": "dashboard_tb.dut.cpu.mem_we",
    "Memory_address": "dashboard_tb.dut.cpu.dmem_addr",
    "Memory_read_data": "dashboard_tb.dut.cpu.dmem_rdata",
    "Memory_write_data": "dashboard_tb.dut.cpu.dmem_wdata",
    "IO_read": "dashboard_tb.dut.io_rd",
    "IO_write": "dashboard_tb.dut.io_wr",
    "IO_ready": "dashboard_tb.dut.io_ready",
    "IO_port": "dashboard_tb.dut.io_port",
    "IO_read_data": "dashboard_tb.dut.io_rdata",
    "IO_write_data": "dashboard_tb.dut.io_wdata",
    "MOSI": "dashboard_tb.dut.spi_mosi",
    "MISO": "dashboard_tb.dut.spi_miso",
    "SCLK": "dashboard_tb.dut.spi_sclk",
    "CS_n": "dashboard_tb.dut.spi_cs_n",
}

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024


class DashboardError(Exception):
    def __init__(self, message: str, status: int = 400, log: str = "") -> None:
        super().__init__(message)
        self.status = status
        self.log = log


def run_process(
    command: list[str],
    cwd: Path,
    timeout: int,
) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(
            command,
            cwd=cwd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            check=False,
        )
    except FileNotFoundError as exc:
        raise DashboardError(
            f"Required tool is not installed or not on PATH: {command[0]}",
            status=503,
        ) from exc
    except subprocess.TimeoutExpired as exc:
        output = exc.stdout or ""
        error = exc.stderr or ""
        if isinstance(output, bytes):
            output = output.decode("utf-8", errors="replace")
        if isinstance(error, bytes):
            error = error.decode("utf-8", errors="replace")
        raise DashboardError(
            f"Tool timed out after {timeout} seconds.",
            status=504,
            log=f"{output}{error}",
        ) from exc


def validate_source(value: Any) -> str:
    if not isinstance(value, str) or not value.strip():
        raise DashboardError("Assembly source must be a non-empty string.")
    if len(value) > MAX_SOURCE_CHARS:
        raise DashboardError(f"Assembly source exceeds {MAX_SOURCE_CHARS} characters.")
    return value


def assemble(source: str, work_dir: Path) -> tuple[list[int], str, str]:
    source_path = work_dir / "program.asm"
    hex_path = work_dir / "program.hex"
    listing_path = work_dir / "program.lst"
    source_path.write_text(source, encoding="utf-8")
    result = run_process(
        [
            sys.executable,
            str(TOOLS / "dsd8asm.py"),
            str(source_path),
            "--output",
            str(hex_path),
            "--listing",
            str(listing_path),
        ],
        cwd=ROOT,
        timeout=ASSEMBLER_TIMEOUT_SECONDS,
    )
    log = (result.stdout + result.stderr).strip()
    if result.returncode:
        raise DashboardError("Assembler rejected the source.", status=422, log=log)
    if not hex_path.is_file() or not listing_path.is_file():
        raise DashboardError("Assembler did not produce its expected output.", status=500, log=log)

    words = [int(line.strip(), 16) for line in hex_path.read_text(encoding="utf-8").splitlines()]
    if len(words) > 512:
        raise DashboardError("Program exceeds the 512-word instruction memory.")
    listing = listing_path.read_text(encoding="utf-8")
    return words, listing, log


def decode_instruction(word: int | None) -> str:
    if word is None:
        return "Unknown instruction"
    opcode = (word >> 12) & 0xF
    rd = (word >> 9) & 0x7
    rs1 = (word >> 6) & 0x7
    rs2 = (word >> 3) & 0x7
    imm8 = word & 0xFF
    addr9 = word & 0x1FF
    io_dir = (word >> 8) & 1
    if opcode == 0x0:
        return "NOP"
    if opcode == 0x1:
        return f"LDI R{rd}, 0x{imm8:02X}"
    if opcode == 0x2:
        return f"LD R{rd}, [R{rs1}]"
    if opcode == 0x3:
        return f"ST [R{rs1}], R{rd}"
    if 0x4 <= opcode <= 0x8:
        return f"{OPCODES[opcode]} R{rd}, R{rs1}, R{rs2}"
    if opcode in (0x9, 0xA):
        return f"{OPCODES[opcode]} R{rd}, R{rs1}"
    if opcode == 0xB:
        return f"CMP R{rs1}, R{rs2}"
    if opcode == 0xC:
        return f"JMP 0x{addr9:03X}"
    if opcode == 0xD:
        return f"{BRANCH_NAMES[rd]} 0x{addr9:03X}"
    if opcode == 0xE:
        return f"OUT 0x{imm8:02X}, R{rd}" if io_dir else f"IN R{rd}, 0x{imm8:02X}"
    if opcode == 0xF:
        return "HLT"
    return "Unknown instruction"


def parse_value(raw: str, base: int = 16) -> int | None:
    value = raw.strip()
    if not value or re.search(r"[xXzZ]", value):
        return None
    try:
        return int(value, base)
    except ValueError:
        return None


def parse_cycles(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    decimal_fields = {
        "cycle", "state", "retire", "rf_we", "rf_addr", "mem_we",
        "io_rd", "io_wr", "io_ready", "halted", "spi_sclk",
        "spi_mosi", "spi_miso", "spi_cs_n",
    }
    with path.open(newline="", encoding="utf-8") as trace_file:
        for raw in csv.DictReader(trace_file):
            row: dict[str, Any] = {}
            for name, value in raw.items():
                if name is None:
                    continue
                row[name] = parse_value(value, 10 if name in decimal_fields else 16)
            row["state_name"] = {0: "FETCH", 1: "EXECUTE", 2: "HALT"}.get(
                row.get("state"), "UNKNOWN"
            )
            row["instruction"] = decode_instruction(row.get("ir"))
            row["registers"] = [row.get(f"r{i}") for i in range(8)]
            flags = row.get("flags_after")
            row["flags"] = (
                {
                    "Z": (flags >> 3) & 1,
                    "N": (flags >> 2) & 1,
                    "C": (flags >> 1) & 1,
                    "V": flags & 1,
                }
                if flags is not None
                else {"Z": None, "N": None, "C": None, "V": None}
            )
            rows.append(row)
    return rows


def decode_spi_frames(trace: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Correlate post-edge pin samples with bus handshakes at the same edge."""
    frames = []
    active = pending_rx = None
    divider = wait_cycles = 0
    previous_cs, previous_clk = 1, 0

    def byte_from_samples(samples, signal):
        bits = [sample[signal] for sample in samples]
        if len(bits) != 8 or any(bit not in (0, 1) for bit in bits):
            return None
        return sum(bit << (7 - index) for index, bit in enumerate(bits))

    for row in trace:
        cycle = row["cycle"]
        cs, sclk = row["spi_cs_n"], row["spi_sclk"]
        if row["io_ready"] == 1:
            if row["io_wr"] == 1 and row["io_port"] == 0x50:
                divider = row["io_wdata"]
            elif row["io_rd"] == 1 and row["io_port"] == 0x53 and pending_rx:
                pending_rx["readback"] = {"cycle": cycle, "byte": row["io_rdata"]}
                pending_rx = None
        tx_request = row["io_wr"] == 1 and row["io_port"] == 0x52
        if tx_request and row["io_ready"] == 0:
            wait_cycles += 1
        if cs == 0 and previous_cs == 1:
            if pending_rx:
                pending_rx["rx_discarded"] = True
                pending_rx = None
            active = {
                "start_cycle": cycle, "end_cycle": None, "divider": divider,
                "tx_write": row["io_wdata"] if tx_request and row["io_ready"] == 1 else None,
                "wait_cycles": wait_cycles, "samples": [], "falling_edges": 0,
                "tx": None, "rx": None, "readback": None, "rx_discarded": False,
                "complete": False,
            }
            frames.append(active)
            wait_cycles = 0
        if active is not None:
            if cs == 0 and previous_clk == 0 and sclk == 1:
                active["samples"].append(
                    {"cycle": cycle, "mosi": row["spi_mosi"], "miso": row["spi_miso"]}
                )
            if previous_clk == 1 and sclk == 0:
                active["falling_edges"] += 1
            if cs == 1:
                active["end_cycle"] = cycle
                active["tx"] = byte_from_samples(active["samples"], "mosi")
                active["rx"] = byte_from_samples(active["samples"], "miso")
                active["complete"] = len(active["samples"]) == active["falling_edges"] == 8
                if active["complete"]:
                    pending_rx = active
                active = None
        previous_cs, previous_clk = cs, sclk
    return frames


def parse_data_memory(path: Path) -> list[dict[str, int | None]]:
    values = []
    with path.open(newline="", encoding="utf-8") as memory_file:
        for address, value in csv.reader(memory_file):
            values.append(
                {"address": int(address, 16), "value": parse_value(value, 16)}
            )
    return values


def format_vcd_value(raw: str, width: int) -> str:
    value = raw.lower()
    if re.search(r"[xz]", value):
        return value
    try:
        number = int(value, 2)
    except ValueError:
        return value
    if width == 1:
        return str(number)
    return f"0x{number:0{math.ceil(width / 4)}X}"


def parse_vcd(path: Path) -> dict[str, Any]:
    scopes: list[str] = []
    path_to_var: dict[str, tuple[str, int]] = {}
    var_width: dict[str, int] = {}
    transitions: dict[str, list[dict[str, Any]]] = {}
    selected_paths = {path: name for name, path in VCD_SIGNALS.items()}
    timescale = "unknown"
    current_time = 0
    end_time = 0
    in_values = False
    timescale_pending = False

    with path.open(encoding="utf-8", errors="replace") as vcd_file:
        for raw_line in vcd_file:
            line = raw_line.strip()
            if not line:
                continue
            if line.startswith("$timescale"):
                timescale = line.replace("$timescale", "").replace("$end", "").strip()
                timescale_pending = not timescale
                continue
            if timescale_pending:
                timescale = line.replace("$end", "").strip()
                timescale_pending = False
                continue
            if line.startswith("$scope"):
                parts = line.split()
                if len(parts) >= 3:
                    scopes.append(parts[2])
                continue
            if line.startswith("$upscope"):
                if scopes:
                    scopes.pop()
                continue
            if line.startswith("$var"):
                parts = line.split()
                if len(parts) >= 5:
                    try:
                        width = int(parts[2])
                    except ValueError:
                        continue
                    identifier = parts[3]
                    name = parts[4]
                    full_path = ".".join(scopes + [name])
                    var_width[identifier] = width
                    if full_path in selected_paths:
                        path_to_var[full_path] = (identifier, width)
                        transitions.setdefault(selected_paths[full_path], [])
                continue
            if line.startswith("$enddefinitions"):
                in_values = True
                continue
            if not in_values or line.startswith("$"):
                continue
            if line.startswith("#"):
                try:
                    current_time = int(line[1:])
                    end_time = current_time
                except ValueError:
                    pass
                continue

            if line[0] in "bB":
                pieces = line[1:].split()
                if len(pieces) != 2:
                    continue
                raw_value, identifier = pieces
            elif line[0] in "01xXzZ":
                raw_value, identifier = line[0], line[1:].strip()
            else:
                continue

            width = var_width.get(identifier)
            if width is None:
                continue
            for full_path, (selected_id, selected_width) in path_to_var.items():
                if identifier == selected_id:
                    signal_name = selected_paths[full_path]
                    signal_data = transitions[signal_name]
                    value = format_vcd_value(raw_value, selected_width)
                    if not signal_data or signal_data[-1]["value"] != value:
                        signal_data.append({"time": current_time, "value": value})

    signals = []
    for name, full_path in VCD_SIGNALS.items():
        var = path_to_var.get(full_path)
        signals.append(
            {
                "name": name,
                "path": full_path,
                "available": var is not None,
                "width": var[1] if var else None,
                "transitions": transitions.get(name, []),
            }
        )
    return {"timescale": timescale, "end_time": end_time, "signals": signals}


def run_simulation(
    source: str,
    spi_rx: int,
    switches: int,
    buttons: int,
    max_cycles: int,
) -> dict[str, Any]:
    BUILD.mkdir(parents=True, exist_ok=True)
    iverilog = shutil.which("iverilog")
    vvp = shutil.which("vvp")
    if not iverilog or not vvp:
        raise DashboardError(
            "Icarus Verilog tools 'iverilog' and 'vvp' are required to run the RTL simulation.",
            status=503,
        )

    run_id = str(uuid.uuid4())
    with tempfile.TemporaryDirectory(prefix="run-", dir=BUILD) as temp_name:
        work_dir = Path(temp_name)
        words, listing, assembler_log = assemble(source, work_dir)
        if not words:
            raise DashboardError("Program contains no instructions.", status=422)
        rtl_sources = sorted(RTL.glob("*.v"))
        compile_command = [
            iverilog,
            "-g2005",
            "-s",
            "dashboard_tb",
            f"-Pdashboard_tb.MAX_CYCLES={max_cycles}",
            f"-Pdashboard_tb.SPI_RX_BYTE={spi_rx}",
            f"-Pdashboard_tb.SWITCHES={switches}",
            f"-Pdashboard_tb.BUTTONS={buttons}",
            "-o",
            str(work_dir / "dashboard_sim.vvp"),
            *[str(item) for item in rtl_sources],
            str(TRACE_TB),
        ]
        compile_result = run_process(compile_command, ROOT, timeout=30)
        compile_log = (compile_result.stdout + compile_result.stderr).strip()
        if compile_result.returncode:
            raise DashboardError(
                "RTL testbench compilation failed.",
                status=500,
                log=compile_log,
            )

        sim_result = run_process(
            [vvp, str(work_dir / "dashboard_sim.vvp")],
            work_dir,
            timeout=SIM_TIMEOUT_SECONDS,
        )
        sim_log = (sim_result.stdout + sim_result.stderr).strip()
        if sim_result.returncode:
            raise DashboardError(
                "RTL simulation failed.",
                status=500,
                log=sim_log,
            )

        required_files = ("cycles.csv", "data_memory.csv", "trace.vcd")
        if any(not (work_dir / file_name).is_file() for file_name in required_files):
            raise DashboardError(
                "RTL simulation did not produce all expected trace files.",
                status=500,
                log=sim_log,
            )
        trace = parse_cycles(work_dir / "cycles.csv")
        if not trace:
            raise DashboardError("RTL simulation produced an empty cycle trace.", status=500)
        waveform = parse_vcd(work_dir / "trace.vcd")
        data_memory = parse_data_memory(work_dir / "data_memory.csv")
        VCD_STORE.mkdir(parents=True, exist_ok=True)
        vcd_path = VCD_STORE / f"{run_id}.vcd"
        shutil.copy2(work_dir / "trace.vcd", vcd_path)

    retired = sum(1 for row in trace if row["retire"] == 1)
    last = trace[-1]
    return {
        "run_id": run_id,
        "vcd_path": vcd_path,
        "summary": {
            "cycles": len(trace),
            "instructions_retired": retired,
            "halted": last["halted"] == 1,
            "hit_cycle_limit": last["halted"] != 1 and len(trace) >= max_cycles,
            "final_pc": last["pc"],
            "registers": last["registers"],
            "flags": last["flags"],
            "leds": next(
                (row["io_wdata"] for row in reversed(trace)
                  if row["io_wr"] == 1 and row["io_ready"] == 1 and row["io_port"] == 0x02),
                0,
            ),
            "spi_rx_slave_byte": spi_rx,
        },
        "trace": trace,
        "spi_frames": decode_spi_frames(trace),
        "memory": {
            "instructions": [
                {"address": address, "value": word, "initialized": True}
                for address, word in enumerate(words)
            ],
            "data": data_memory,
        },
        "waveform": waveform,
        "listing": listing,
        "log": "\n".join(part for part in (assembler_log, compile_log, sim_log) if part),
    }


def remember_run(result: dict[str, Any]) -> None:
    with RUN_LOCK:
        RUNS[result["run_id"]] = result
        RUNS.move_to_end(result["run_id"])
        while len(RUNS) > MAX_CACHED_RUNS:
            _, expired = RUNS.popitem(last=False)
            vcd_path = expired.get("vcd_path")
            if isinstance(vcd_path, Path) and vcd_path.parent == VCD_STORE:
                for cached_file in (vcd_path, vcd_path.with_suffix(".gtkw")):
                    try:
                        cached_file.unlink()
                    except FileNotFoundError:
                        pass


def cached_run(run_id: str) -> dict[str, Any]:
    try:
        canonical_id = str(uuid.UUID(run_id))
    except (ValueError, AttributeError) as exc:
        raise DashboardError("Unknown simulation run.", status=404) from exc
    with RUN_LOCK:
        result = RUNS.get(canonical_id)
    if result is None:
        raise DashboardError("Simulation result expired; run the program again.", status=404)
    return result


def json_error(error: DashboardError):
    payload = {"error": str(error)}
    if error.log:
        payload["log"] = error.log
    return jsonify(payload), error.status


def write_gtkwave_savefile(vcd_path: Path, waveform: dict[str, Any]) -> Path:
    save_path = vcd_path.with_suffix(".gtkw")
    zoom = GTKWAVE_FIT_REFERENCE_ZOOM - math.log2(
        max(waveform["end_time"], 1) / GTKWAVE_FIT_REFERENCE_END_TIME
    )
    signal_paths = []
    for signal in waveform["signals"]:
        if not signal["available"]:
            continue
        path = signal["path"]
        width = signal["width"]
        if width and width > 1:
            path = f"{path}[{width - 1}:0]"
        signal_paths.append(path)
    lines = [
        "[*]",
        "[*] GTKWave Analyzer",
        f'[dumpfile] "{vcd_path.as_posix()}"',
        f'[savefile] "{save_path.as_posix()}"',
        "[timestart] 0",
        "[size] 1200 800",
        "[pos] -1 -1",
        f"*{zoom:.6f} -1" + " -1" * 26,
        "[sst_width] 220",
        "[signals_width] 190",
        "@28",
        *signal_paths,
    ]
    try:
        save_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    except OSError as error:
        raise DashboardError(
            f"Unable to create the GTKWave signal list: {error}",
            status=500,
        ) from error
    return save_path


@app.get("/")
def index():
    return send_from_directory(DASHBOARD, "index.html")


@app.get("/dashboard/<path:filename>")
def dashboard_asset(filename: str):
    return send_from_directory(DASHBOARD, filename)


@app.get("/api/health")
def health():
    return jsonify(
        {
            "status": "online",
            "python": sys.version.split()[0],
            "flask": True,
            "tools": {
                "iverilog": shutil.which("iverilog") is not None,
                "vvp": shutil.which("vvp") is not None,
                "verilator": shutil.which("verilator") is not None,
            },
        }
    )


@app.get("/api/examples")
def examples():
    result = []
    for example_id, (category, label, path) in EXAMPLES.items():
        try:
            source = path.read_text(encoding="utf-8")
        except OSError as exc:
            raise DashboardError(f"Could not load example '{example_id}'.", status=500) from exc
        result.append(
            {
                "id": example_id,
                "category": category,
                "label": label,
                "source": source,
            }
        )
    return jsonify({"examples": result})


@app.post("/api/assemble")
def assemble_api():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({"error": "Expected a JSON object."}), 400
    try:
        source = validate_source(body.get("source"))
        BUILD.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="assemble-", dir=BUILD) as temp_name:
            words, listing, log = assemble(source, Path(temp_name))
        return jsonify(
            {
                "words": [f"{word:04X}" for word in words],
                "count": len(words),
                "listing": listing,
                "log": log,
            }
        )
    except DashboardError as error:
        return json_error(error)
    except OSError as error:
        return jsonify({"error": f"File operation failed: {error}"}), 500


@app.post("/api/run")
def run_api():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({"error": "Expected a JSON object."}), 400
    try:
        source = validate_source(body.get("source"))
        options = {
            "spi_rx": ("SPI receive byte", 0, 255, 0x3C),
            "switches": ("Switches", 0, 255, 0),
            "buttons": ("Buttons", 0, 31, 0),
            "max_cycles": ("Maximum cycles", 1, MAX_SIM_CYCLES, 2500),
        }
        values: dict[str, int] = {}
        for key, (label, minimum, maximum, default) in options.items():
            value = body.get(key, default)
            if type(value) is not int or not minimum <= value <= maximum:
                raise DashboardError(f"{label} must be an integer from {minimum} to {maximum}.")
            values[key] = value
        result = run_simulation(source, **values)
        remember_run(result)
        return jsonify(
            {
                "run_id": result["run_id"],
                "summary": result["summary"],
                "spi_frames": result["spi_frames"],
                "listing": result["listing"],
                "log": result["log"],
            }
        )
    except DashboardError as error:
        return json_error(error)
    except OSError as error:
        return jsonify({"error": f"Simulation file operation failed: {error}"}), 500


@app.post("/api/runs/<run_id>/gtkwave")
def open_gtkwave(run_id: str):
    try:
        result = cached_run(run_id)
        vcd_path = result.get("vcd_path")
        if not isinstance(vcd_path, Path) or vcd_path.parent != VCD_STORE or not vcd_path.is_file():
            raise DashboardError("The VCD file for this run is no longer available.", status=404)
        configured_executable = os.environ.get("GTKWAVE_EXECUTABLE", "").strip().strip('"')
        if configured_executable:
            executable_path = Path(configured_executable).expanduser()
            if not executable_path.is_file():
                raise DashboardError(
                    "GTKWAVE_EXECUTABLE does not point to a file. Set it to the full path of gtkwave.exe.",
                    status=503,
                )
            executable = str(executable_path)
        else:
            executable = shutil.which("gtkwave") or shutil.which("gtkwave.exe")
        if not executable:
            raise DashboardError(
                "GTKWave executable not found. Add its bin directory to PATH or set "
                "GTKWAVE_EXECUTABLE to the full path of gtkwave.exe, then restart the dashboard server.",
                status=503,
            )
        save_path = write_gtkwave_savefile(vcd_path, result["waveform"])
        try:
            subprocess.Popen(
                [executable, str(vcd_path), str(save_path)],
                cwd=ROOT,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError as error:
            raise DashboardError(f"Unable to launch GTKWave: {error}", status=503) from error
        return jsonify({"message": "GTKWave opened for this RTL run."})
    except DashboardError as error:
        return json_error(error)


@app.get("/api/runs/<run_id>/trace")
def run_trace(run_id: str):
    try:
        result = cached_run(run_id)
        return jsonify({"run_id": result["run_id"], "trace": result["trace"]})
    except DashboardError as error:
        return json_error(error)


@app.get("/api/runs/<run_id>/memory")
def run_memory(run_id: str):
    try:
        result = cached_run(run_id)
        return jsonify({"run_id": result["run_id"], "memory": result["memory"]})
    except DashboardError as error:
        return json_error(error)


@app.get("/api/runs/<run_id>/waveform")
def run_waveform(run_id: str):
    try:
        result = cached_run(run_id)
        available = {signal["name"]: signal for signal in result["waveform"]["signals"]}
        requested = request.args.get("signals", "")
        names = [name for name in requested.split(",") if name]
        if names:
            unknown = [name for name in names if name not in VCD_SIGNALS]
            if unknown:
                raise DashboardError(f"Unknown waveform signal(s): {', '.join(unknown)}")
            signals = [available[name] for name in names]
        else:
            signals = list(available.values())
        return jsonify(
            {
                "run_id": result["run_id"],
                "timescale": result["waveform"]["timescale"],
                "end_time": result["waveform"]["end_time"],
                "signals": signals,
            }
        )
    except DashboardError as error:
        return json_error(error)


@app.get("/api/docs")
def list_docs():
    return jsonify({"documents": [{"id": key, "title": title} for key, (title, _) in DOCS.items()]})


@app.get("/api/docs/<doc_id>")
def get_doc(doc_id: str):
    if doc_id not in DOCS:
        return jsonify({"error": "Unknown document."}), 404
    title, path = DOCS[doc_id]
    try:
        return jsonify({"id": doc_id, "title": title, "content": path.read_text(encoding="utf-8")})
    except OSError as error:
        return jsonify({"error": f"Could not load document: {error}"}), 500


def run_spi_benches() -> tuple[int, str]:
    iverilog = shutil.which("iverilog")
    vvp = shutil.which("vvp")
    if not iverilog or not vvp:
        raise DashboardError("Icarus Verilog tools are required for SPI tests.", status=503)
    logs: list[str] = []
    rtl_sources = sorted(RTL.glob("*.v"))
    for bench_name in ("tb_spi_master.v", "tb_spi_top.v"):
        with tempfile.TemporaryDirectory(prefix="verify-spi-", dir=BUILD) as temp_name:
            output = Path(temp_name) / "bench.vvp"
            command = [
                iverilog, "-g2005", "-s", Path(bench_name).stem,
                "-o", str(output),
                *[str(item) for item in rtl_sources],
                str(TB / bench_name),
            ]
            compiled = run_process(command, ROOT, timeout=30)
            logs.append(f"$ iverilog {bench_name}\n{compiled.stdout}{compiled.stderr}")
            if compiled.returncode:
                return compiled.returncode, "\n".join(logs)
            simulated = run_process([vvp, str(output)], ROOT, timeout=30)
            logs.append(f"$ vvp {bench_name}\n{simulated.stdout}{simulated.stderr}")
            if simulated.returncode or "TESTBENCH: PASS" not in simulated.stdout:
                return simulated.returncode or 1, "\n".join(logs)
    return 0, "\n".join(logs)


def run_integration_benches() -> tuple[int, str]:
    iverilog = shutil.which("iverilog")
    vvp = shutil.which("vvp")
    if not iverilog or not vvp:
        raise DashboardError("Icarus Verilog tools are required for integration tests.", status=503)
    logs: list[str] = []
    rtl_sources = sorted(RTL.glob("*.v"))
    for bench_name in ("tb_dsd8_top.v", "tb_spi_top.v"):
        with tempfile.TemporaryDirectory(prefix="verify-integration-", dir=BUILD) as temp_name:
            output = Path(temp_name) / "bench.vvp"
            command = [
                iverilog, "-g2005", "-s", Path(bench_name).stem,
                "-o", str(output),
                *[str(item) for item in rtl_sources],
                str(TB / bench_name),
            ]
            compiled = run_process(command, ROOT, timeout=30)
            logs.append(f"$ iverilog {bench_name}\n{compiled.stdout}{compiled.stderr}")
            if compiled.returncode:
                return compiled.returncode, "\n".join(logs)
            simulated = run_process([vvp, str(output)], ROOT, timeout=30)
            logs.append(f"$ vvp {bench_name}\n{simulated.stdout}{simulated.stderr}")
            if simulated.returncode or "TESTBENCH: PASS" not in simulated.stdout:
                return simulated.returncode or 1, "\n".join(logs)
    return 0, "\n".join(logs)


def run_lint() -> tuple[int, str]:
    verilator = shutil.which("verilator")
    if not verilator:
        raise DashboardError("Verilator is required for lint.", status=503)
    rtl_sources = sorted(RTL.glob("*.v"))
    logs = []
    for top in ("dsd8_top", "dsd8_spi_top"):
        result = run_process(
            [verilator, "--lint-only", "-Wall", "--top-module", top,
             *[str(item) for item in rtl_sources]],
            ROOT,
            timeout=60,
        )
        logs.append(f"$ verilator --lint-only -Wall --top-module {top}\n{result.stdout}{result.stderr}")
        if result.returncode:
            return result.returncode, "\n".join(logs)
    return 0, "\n".join(logs)


VERIFY_SUITES = {
    "unit": ("Local unit tests", "python scripts/run_unit_tests.py"),
    "conformance": ("Local conformance suite", "python scripts/run_conformance.py"),
    "integration": ("Baseline + SPI integration tests", "Icarus Verilog integration benches"),
    "spi": ("SPI master + top-level tests", "Icarus Verilog SPI benches"),
    "lint": ("Verilator lint (both tops)", "Verilator lint"),
}


@app.post("/api/verify")
def verify_api():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({"error": "Expected a JSON object."}), 400
    suite = body.get("suite")
    if suite not in VERIFY_SUITES:
        return jsonify({"error": "Choose a supported verification suite."}), 400
    title, _ = VERIFY_SUITES[suite]
    BUILD.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    try:
        with VERIFY_LOCK:
            if suite == "unit":
                result = run_process(
                    [sys.executable, str(SCRIPTS / "run_unit_tests.py")],
                    ROOT,
                    VERIFY_TIMEOUT_SECONDS,
                )
                code, log = result.returncode, result.stdout + result.stderr
            elif suite == "conformance":
                result = run_process(
                    [sys.executable, str(SCRIPTS / "run_conformance.py")],
                    ROOT,
                    VERIFY_TIMEOUT_SECONDS,
                )
                code, log = result.returncode, result.stdout + result.stderr
            elif suite == "spi":
                code, log = run_spi_benches()
            elif suite == "integration":
                code, log = run_integration_benches()
            else:
                code, log = run_lint()
    except DashboardError as error:
        return json_error(error)
    return jsonify(
        {
            "suite": suite,
            "title": title,
            "success": code == 0,
            "exit_code": code,
            "duration_seconds": round(time.monotonic() - started, 2),
            "classification": "Locally authored project tests; not instructor-official results.",
            "log": log.strip(),
        }
    )


if __name__ == "__main__":
    print("DSD-8 Processor: http://127.0.0.1:8000")
    app.run(host="127.0.0.1", port=8000, debug=False, threaded=True)
