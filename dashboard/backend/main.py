"""main.py -- DSD-8 Studio backend (FastAPI).

Serves the dashboard API and the built frontend. All processor data comes
from simdrv.py (real tools, real RTL); all filter data comes from dsp.py
(scipy). Run with:
    cd dashboard/backend && python -m uvicorn main:app --port 8010
then open http://127.0.0.1:8010
"""
import json
import pathlib
import re
import subprocess
import sys
import time

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BACKEND = pathlib.Path(__file__).resolve().parent
REPO = BACKEND.parents[1]
sys.path.insert(0, str(BACKEND))
import dsp    # noqa: E402
import simdrv  # noqa: E402

app = FastAPI(title="DSD-8 Studio", version="1.0")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
)

FRONTEND_DIST = BACKEND.parent / "frontend" / "dist"
DEMO_DIR = REPO / "tests" / "demo"
SAMPLE_DIR = REPO / "tests" / "conformance"
LIB_DIR = REPO / "tests" / "library"

session = {"prepared": None, "golden": None}


class LoadBody(BaseModel):
    source: str | None = None
    name: str | None = None


class SimBody(BaseModel):
    cycles: int = 0


class DesignBody(BaseModel):
    method: str = "butter"
    ftype: str = "lowpass"
    order: int = 4
    wn: float | list[float] = 100.0
    fs: float = 1000.0


class ApplyBody(BaseModel):
    design: dict
    x: list[float]
    filtfilt: bool = False


def _load_named(name: str) -> str:
    for base in (DEMO_DIR, SAMPLE_DIR):
        p = base / f"{name}.asm"
        if p.exists():
            return p.read_text()
    raise HTTPException(404, f"no program named {name!r}")


@app.get("/api/health")
def health():
    return {"ok": True, "repo": str(REPO)}


@app.get("/api/programs")
def programs():
    out = []
    for base, tag in ((LIB_DIR, "library"), (DEMO_DIR, "demo"), (SAMPLE_DIR, "conformance")):
        for p in sorted(base.glob("*.asm")):
            out.append({"name": p.stem, "tag": tag})
    return out


@app.post("/api/load")
def load(body: LoadBody):
    source = body.source if body.source is not None else (
        _load_named(body.name) if body.name else None)
    if not source:
        raise HTTPException(400, "provide 'source' or 'name'")
    try:
        prepared = simdrv.prepare(source)
    except Exception as e:
        raise HTTPException(400, f"assembly failed: {e}")
    session["prepared"] = prepared
    session["golden"] = simdrv.golden(prepared["dir"])
    return {
        "listing": prepared["listing"],
        "labels": prepared["labels"],
        "n_words": prepared["n_words"],
        "golden": session["golden"],
    }


class AssembleBody(BaseModel):
    source: str


@app.get("/api/library")
def library():
    """The demonstration catalog: 12 beginner programs + 5 advanced examples,
    each with its full assembly source (assembled later by /api/load)."""
    cat_file = LIB_DIR / "catalog.json"
    if not cat_file.exists():
        raise HTTPException(404, "catalog.json not found")
    catalog = json.loads(cat_file.read_text(encoding="utf-8"))
    out = {}
    for group in ("beginner", "advanced"):
        entries = []
        for e in catalog[group]:
            asm = LIB_DIR / e["file"]
            if not asm.exists():
                asm = DEMO_DIR / e["file"]
            e2 = dict(e)
            e2["source"] = asm.read_text(encoding="utf-8") if asm.exists() else ""
            entries.append(e2)
        out[group] = entries
    return out


@app.get("/api/program-source/{name}")
def program_source(name: str):
    """The .asm SOURCE text of a built-in program, for the editor's example loader."""
    for base in (DEMO_DIR, SAMPLE_DIR, LIB_DIR):
        p = base / f"{name}.asm"
        if p.exists():
            return {"source": p.read_text(encoding="utf-8")}
    raise HTTPException(404, f"no program named {name!r}")


@app.post("/api/assemble")
def assemble(body: AssembleBody):
    """Editor diagnostics: full listing + ALL errors with line numbers.
    Uses the instructor's assembler only -- no fake assembly."""
    return simdrv.assemble_diagnostics(body.source)


@app.post("/api/sim")
def sim(body: SimBody):
    if not session["prepared"]:
        raise HTTPException(400, "load a program first (POST /api/load)")
    try:
        return simdrv.run_rtl(session["prepared"]["dir"], body.cycles)
    except Exception as e:
        raise HTTPException(500, f"simulation failed: {e}")


# ---------------- verification (real script runs, cached) ----------------
_verif = {"t": 0.0, "data": None}


@app.post("/api/verify/run")
def verify_run():
    if _verif["data"] and time.time() - _verif["t"] < 60:
        return _verif["data"]
    data = {"unit": [], "conformance": [], "alu_coverage": [], "bugs": None}
    try:
        r = subprocess.run([sys.executable, "-I", "scripts/run_unit_tests.py"],
                           cwd=str(REPO), capture_output=True, text=True, timeout=600)
        data["unit"] = _parse_table(r.stdout)
        data["unit_exit"] = r.returncode
    except Exception as e:
        data["unit_error"] = str(e)
    try:
        r = subprocess.run([sys.executable, "-I", "scripts/run_conformance.py"],
                           cwd=str(REPO), capture_output=True, text=True, timeout=600)
        data["conformance"] = _parse_table(r.stdout)
        data["conformance_exit"] = r.returncode
    except Exception as e:
        data["conformance_error"] = str(e)
    # lint gate: both required simulation tops must compile cleanly (real runs)
    try:
        import simdrv as _sd
        iverilog = _sd._find_tool("iverilog")
        rtl = sorted((REPO / "rtl").glob("*.v"))
        datapath = [REPO / "tb" / name for name in
                    ("alu.v", "flags_reg.v", "register_file.v")]
        lint = []
        for tname, tb in (("conformance harness (tb_dsd8_fixed)", REPO / "sim" / "tb_dsd8_fixed.v"),
                          ("dashboard harness (tb_dashboard)", REPO / "sim" / "tb_dashboard.v")):
            r = subprocess.run([iverilog, "-g2005", "-t", "null"] +
                               [str(s) for s in rtl + datapath] +
                               [str(REPO / "sim" / "peripherals.v"), str(tb)],
                               cwd=str(REPO), capture_output=True, text=True, timeout=120)
            lint.append({"name": tname, "result": "PASS" if r.returncode == 0 else "FAIL",
                         "detail": (r.stdout + r.stderr).strip()[-300:]})
        data["lint"] = lint
    except Exception as e:
        data["lint_error"] = str(e)
    tb_alu = REPO / "build" / "unit" / "tb_alu.vvp"
    if tb_alu.exists():
        r = subprocess.run(["vvp", str(tb_alu)], capture_output=True, text=True, timeout=300)
        data["alu_coverage"] = [l for l in (r.stdout + r.stderr).splitlines()
                                if l.startswith("  COVERAGE") or l.startswith("  VECTORS")]
    buglog = REPO / "doc" / "bug_log_template.md"
    if buglog.exists():
        rows = [l for l in buglog.read_text().splitlines()
                if re.match(r"^\| \d+ \|", l)]
        data["bugs"] = {"count": len(rows),
                        "by_found_by": _count_found_by(rows)}
    # student-authored assembly suite (regenerated by its own runner)
    st_report = REPO / "doc" / "student_test_results.md"
    if st_report.exists():
        student = []
        for line in st_report.read_text().splitlines():
            m = re.match(r"^\| (S\d+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| (PASS|FAIL|ERROR) \|", line)
            if m:
                student.append({"id": m.group(1), "purpose": m.group(2).strip(),
                                "expected": m.group(4).strip(), "actual": m.group(5).strip(),
                                "status": m.group(6)})
        data["student"] = student
    _verif["t"] = time.time()
    _verif["data"] = data
    return data


def _parse_table(text: str):
    out = []
    for line in text.splitlines():
        m = re.match(r"^(\S+)\s+(PASS|FAIL|ERROR)\b", line)
        if m:
            out.append({"name": m.group(1), "result": m.group(2)})
    return out


def _count_found_by(rows):
    counts = {}
    for row in rows:
        cells = [c.strip() for c in row.split("|")]
        if len(cells) > 5:
            key = cells[5].split("(")[0].strip()
            counts[key] = counts.get(key, 0) + 1
    return counts


# ---------------- tunable digital filter (software feature) ----------------
@app.get("/api/filter/presets")
def filter_presets():
    out = []
    for name in ("sine", "sine_mix", "square", "triangle", "sawtooth", "step", "impulse", "white_noise"):
        p = dsp.preset(name)
        p["x"] = p["x"][:400]           # preview payload; /filter/signal has the full one
        p["n"] = len(dsp.preset(name)["x"])
        out.append(p)
    return out


@app.get("/api/filter/signal/{name}")
def filter_signal(name: str, fs: float = 1000.0, seconds: float = 1.0):
    try:
        return dsp.preset(name, fs=fs, seconds=seconds)
    except Exception as e:
        raise HTTPException(400, str(e))


@app.post("/api/filter/design")
def filter_design(body: DesignBody):
    try:
        return dsp.design(body.method, body.ftype, body.order, body.wn, body.fs)
    except Exception as e:
        raise HTTPException(400, str(e))


@app.post("/api/filter/apply")
def filter_apply(body: ApplyBody):
    try:
        return dsp.apply(body.x, body.design, body.filtfilt)
    except Exception as e:
        raise HTTPException(400, str(e))


class CsvBody(BaseModel):
    text: str


@app.post("/api/filter/upload")
def filter_upload(body: CsvBody):
    try:
        return dsp.parse_csv(body.text)
    except Exception as e:
        raise HTTPException(400, str(e))


# ---------------- static frontend ----------------
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="ui")
else:
    @app.get("/")
    def fallback():
        return {"message": "DSD-8 Studio API is running; build the frontend "
                           "(dashboard/frontend) or use the /api/* endpoints directly."}
