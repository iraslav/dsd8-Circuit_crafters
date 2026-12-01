"""simdrv.py -- simulation driver for DSD-8 Studio.

Every piece of data the dashboard shows comes from real tools in this
repository: the instructor's assembler (tools/dsd8asm.py), the golden
reference simulator (tools/dsd8sim.py), and the actual RTL compiled and
run under Icarus Verilog with the instrumented harness sim/tb_dashboard.v.
Nothing here fabricates processor state.

Run protocol: vvp is re-executed from cycle 0 for every request with
+cycles=N (N=0 runs to halt). Programs are tiny, so this is instant, and
it makes stepping stateless and exact.
"""
import hashlib
import pathlib
import re
import shutil
import subprocess
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
TOOLS = REPO / "tools"
RTL = REPO / "rtl"
SIM = REPO / "sim"
WORK = pathlib.Path(__file__).resolve().parent / "work"
MAX_CYCLES = 500000

_cache = None


def get_tools():
    global _cache
    if _cache is None:
        sys.path.insert(0, str(TOOLS))
        import dsd8asm
        import dsd8sim
        _cache = (dsd8asm, dsd8sim)
    return _cache


def assemble_diagnostics(source: str) -> dict:
    """Assemble with full error diagnostics for the editor UI.

    Returns {ok, listing, labels, n_words, errors:[{line, message}]}.
    Walks the source with the instructor assembler's own tokenize/encode so
    ALL errors are collected with line numbers (no fake assembler, no
    reimplementation of the ISA)."""
    dsd8asm, _ = get_tools()
    errors = []
    labels: dict = {}
    instr_lines = []      # (line_no, mnemonic, operands, addr)
    listing = []
    words = []
    addr = 0
    for line_no, raw in enumerate(source.splitlines(), start=1):
        label, mnemonic, operands = dsd8asm.tokenize(raw, line_no)
        if label:
            if label in labels:
                errors.append({"line": line_no, "message": f"label '{label}' redefined"})
            labels[label] = addr
        if mnemonic:
            mu = mnemonic.upper()
            if mu not in dsd8asm.OPCODES and mu not in dsd8asm.BRANCHES and mu not in ("MOV", "NOT"):
                errors.append({"line": line_no, "message": f"unknown mnemonic '{mu}'"})
                addr += 1          # keep following addresses aligned
                continue
            instr_lines.append((line_no, mu, operands, addr))
            addr += 1
    for line_no, mnemonic, operands, a in instr_lines:
        try:
            w, text = dsd8asm.encode(mnemonic, operands, a, labels, line_no)
            words.append(w)
            listing.append({"addr": a, "word": f"{w:04X}", "text": text})
        except dsd8asm.AsmError as e:
            errors.append({"line": line_no, "message": str(e).split(": ", 1)[-1]})
    return {
        "ok": len(errors) == 0,
        "listing": listing,
        "labels": labels,
        "n_words": len(words),
        "errors": sorted(errors, key=lambda e: e["line"]),
    }


def _find_tool(name: str) -> str:
    """Locate an Icarus Verilog executable with a clear failure message.
    Resolution order: PATH, then the standard Windows install directory."""
    found = shutil.which(name)
    if found:
        return found
    for cand in (pathlib.Path("C:/iverilog/bin"), pathlib.Path.home() / "iverilog" / "bin"):
        exe = cand / (name + ".exe")
        if exe.exists():
            return str(exe)
    raise RuntimeError(
        f"'{name}' was not found on this machine. Install Icarus Verilog "
        f"(the Windows build installs to C:\\iverilog by default — "
        f"sourceforge.net/projects/iverilog/files/), then click Retry in the "
        f"dashboard. The backend does not need a restart if it installs to C:\\iverilog."
    )


def prepare(source: str) -> dict:
    """Assemble a program, cache a padded hex image, compile the RTL once."""
    dsd8asm, _ = get_tools()
    words, labels, listing = dsd8asm.assemble(source)
    key = hashlib.md5(source.encode()).hexdigest()[:12]
    d = WORK / key
    d.mkdir(parents=True, exist_ok=True)
    (d / "prog.asm").write_text(source)
    padded = words + [0x0000] * (512 - len(words))
    (d / "program.hex").write_text("".join(f"{w:04X}\n" for w in padded))

    exe = d / "sim.vvp"
    ver_marker = d / "toolchain.version"
    iverilog = _find_tool("iverilog")
    ver = subprocess.run([iverilog, "-V"], capture_output=True, text=True).stdout.splitlines()[0]
    srcs = (sorted(RTL.glob("*.v"))
            + [REPO / "tb" / name for name in
               ("alu.v", "flags_reg.v", "register_file.v")]
            + [SIM / "peripherals.v", SIM / "tb_dashboard.v"])
    source_marker = ver + "\n" + "\n".join(
        f"{source.relative_to(REPO)}:{hashlib.sha256(source.read_bytes()).hexdigest()}"
        for source in srcs
    )
    # Recompile when the toolchain or any Verilog source changes.
    if (not exe.exists() or not ver_marker.exists()
            or ver_marker.read_text(encoding="utf-8") != source_marker):
        r = subprocess.run([iverilog, "-g2005", "-o", str(exe)] + [str(s) for s in srcs],
                           capture_output=True, text=True, timeout=120)
        if r.returncode:
            raise RuntimeError("iverilog failed: " + (r.stdout + r.stderr)[-2000:])
        ver_marker.write_text(source_marker, encoding="utf-8")

    return {
        "dir": d,
        "listing": [{"addr": a, "word": f"{w:04X}", "text": t} for a, w, t in listing],
        "labels": labels,
        "n_words": len(words),
    }


def golden(d: pathlib.Path, max_instrs: int = 200000) -> dict:
    """Run the instructor's golden reference simulator on the same image."""
    _, dsd8sim = get_tools()
    trace_lines, state = dsd8sim.run(str(d / "program.hex"), max_instrs=max_instrs)
    return {
        "state": state,
        "trace": [dsd8sim.format_trace_line(t) for t in trace_lines],
    }


def run_rtl(d: pathlib.Path, cycles: int) -> dict:
    """Run the real RTL for `cycles` cycles (0 = until halt) and parse the log."""
    log = d / "dashboard.log"
    if log.exists():
        log.unlink()
    n = max(0, min(int(cycles), MAX_CYCLES))
    vvp = _find_tool("vvp")
    subprocess.run([vvp, str(d / "sim.vvp"), f"+cycles={n}"],
                   cwd=str(d), capture_output=True, text=True, timeout=300)
    if not log.exists():
        raise RuntimeError("simulation produced no dashboard.log")
    return parse_log(log.read_text().splitlines())


def parse_log(lines):
    cycles, retires, writes, uart, dmem = [], [], [], [], {}
    final = None
    for line in lines:
        p = line.split()
        if not p:
            continue
        t = p[0]
        if t == "C":
            rec = {
                "cyc": int(p[1]), "pc": int(p[2], 16), "ir": int(p[3], 16),
                "retire": p[4] == "1", "halted": p[5] == "1", "stall": p[6] == "1",
                "pc_en": p[7] == "1", "pc_load": p[8] == "1",
                "rf_we": p[9] == "1", "mem_we": p[10] == "1",
                "io_rd": p[11] == "1", "io_wr": p[12] == "1",
                "port": int(p[13], 16), "wdata": int(p[14], 16), "rdata": int(p[15], 16),
                "ready": p[16] == "1", "flags_we": p[17] == "1", "wb_sel": int(p[18], 2),
                "leds": int(p[19], 16), "seg_value": int(p[20], 16),
                "seg_enable": int(p[21], 16),
                "fsm": {"0": "run", "1": "wait", "2": "halt"}.get(p[22], "run"),
                "alu_a": int(p[23], 16), "alu_b": int(p[24], 16),
                "alu_res": int(p[25], 16),
                "alu_z": p[26] == "1", "alu_n": p[27] == "1",
                "alu_c": p[28] == "1", "alu_v": p[29] == "1",
                # added later (dashboards compiled before this produce no
                # fields 30+): memory read data, write-back data, memory
                # address/data and the gated register-file write enable
                "mem_rdata": int(p[30], 16) if len(p) > 30 else 0,
                "wb_data": int(p[31], 16) if len(p) > 31 else 0,
                "mem_addr": int(p[32], 16) if len(p) > 32 else 0,
                "mem_wdata": int(p[33], 16) if len(p) > 33 else 0,
                "rf_we_q": p[34] == "1" if len(p) > 34 else False,
            }
            # ALU operands/result are only architecturally meaningful for the
            # eight ALU opcodes (0x4..0xB); mark everything else idle
            op = rec["ir"] >> 12
            rec["alu_active"] = 0x4 <= op <= 0xB
            cycles.append(rec)
        elif t == "G":
            cycles[-1]["regs"] = [int(x, 16) for x in p[1:9]]
        elif t == "R":
            retires.append({
                "cyc": int(p[1]), "pc": int(p[2], 16), "ir": int(p[3], 16),
                "rf_we": p[4] == "1", "rf_addr": int(p[5]), "rf_data": int(p[6], 16),
                "mem_we": p[7] == "1", "mem_addr": int(p[8], 16),
                "mem_data": int(p[9], 16), "flags": p[10],
            })
        elif t == "W":
            writes.append({
                "cyc": cycles[-1]["cyc"] if cycles else 0,
                "addr": int(p[1], 16), "val": int(p[2], 16),
            })
        elif t == "S":
            final = {
                "regs": [int(x, 16) for x in p[1:9]], "flags": p[9],
                "cycles": int(p[10]), "halted": p[11] == "1",
            }
        elif t == "D":
            dmem[int(p[1], 16)] = int(p[2], 16)
        elif t == "U":
            uart.append(int(p[1], 16))

    # architectural register values AFTER each retire (replayed, in order)
    regs = [0] * 8
    prev_cyc = 0
    for r in retires:
        if r["rf_we"]:
            regs[r["rf_addr"]] = r["rf_data"]
        r["regs_after"] = regs.copy()
        r["latency"] = r["cyc"] - prev_cyc   # cycles this instruction took
        prev_cyc = r["cyc"]

    perf = perf_stats(cycles, retires, final)
    return {
        "cycles": cycles, "retires": retires, "writes": writes,
        "uart": uart, "dmem": {str(k): v for k, v in dmem.items()},
        "final": final, "perf": perf,
    }


def perf_stats(cycles, retires, final):
    """Performance figures computed from actual simulation events."""
    total = final["cycles"] if final else (cycles[-1]["cyc"] if cycles else 0)
    n_ret = len(retires)
    stall = sum(1 for c in cycles if c["stall"])
    per_opcode = {}
    for r in retires:
        op = r["ir"] >> 12
        e = per_opcode.setdefault(op, {"count": 0, "cycles": 0})
        e["count"] += 1
        e["cycles"] += r["latency"]
    return {
        "total_cycles": total,
        "retired": n_ret,
        "cpi": round(total / n_ret, 3) if n_ret else None,
        "stall_cycles": stall,
        "simulated_ns": total * 10,          # 10 ns clock in tb_dashboard
        "per_opcode": {
            f"0x{op:X}": {"count": e["count"],
                          "avg_cycles": round(e["cycles"] / e["count"], 2)}
            for op, e in sorted(per_opcode.items())
        },
    }
