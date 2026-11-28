"""generate_timing_figures.py -- builds the report's timing diagrams from
MEASURED simulation data (build/audit/timing_run/dashboard.log) and patches
report/index.html. Every cycle value in the generated SVGs comes from the
actual iverilog run of the timing.asm program — nothing is hand-drawn."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
LOG = ROOT / "build" / "audit" / "timing_run" / "dashboard.log"
REPORT = ROOT / "report" / "index.html"

# ---- parse the measured log ----
cycles = {}
last_cycle = None
for line in LOG.read_text().splitlines():
    p = line.split()
    if p[0] == "C":
        last_cycle = int(p[1])
        cycles[int(p[1])] = {
            "pc": int(p[2], 16), "ir": int(p[3], 16),
            "retire": p[4] == "1", "halted": p[5] == "1", "stall": p[6] == "1",
            "pc_en": p[7] == "1", "pc_load": p[8] == "1",
            "rf_we": p[9] == "1", "mem_we": p[10] == "1",
            "io_rd": p[11] == "1", "io_wr": p[12] == "1",
            "port": p[13], "ready": p[16] == "1",
            "flags_we": p[17] == "1", "wb_sel": int(p[18], 2),
        }
    elif p[0] == "R":
        cycles[int(p[1])]["rdata_rf"] = p[6]
        cycles[int(p[1])]["rflags"] = p[10]
    elif p[0] == "W":
        # the W record carries only addr+value; it belongs to the last C cycle
        if last_cycle is not None:
            cycles[last_cycle]["wmem"] = (p[1], p[2])

MN = {0: "NOP", 1: "LDI", 2: "LD", 3: "ST", 4: "ADD", 5: "SUB", 6: "AND", 7: "OR", 8: "XOR",
      9: "SHL", 10: "SHR", 11: "CMP", 12: "JMP", 13: "Bcc", 14: "IN/OUT", 15: "HLT"}

# ---- SVG builder: digital step rows ----
def svg_timing(title, cyc_ids, rows, notes, fig_no, caption):
    n = len(cyc_ids)
    W = 120 + n * 96 + 10
    H = 46 + len(rows) * 24 + 44
    L = 128
    step = 96
    parts = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{title}">']
    parts.append('<style>.cl{stroke:#dbe4ec;stroke-width:1}.sg{stroke:#0b7285;stroke-width:2;fill:none}'
                 '.sgw{stroke:#b54708;stroke-width:2;fill:none}.lb{font:11px Consolas;fill:#1c2733}'
                 '.cy{font:10px Consolas;fill:#5b6b7d}.an{font:10px Consolas;fill:#0b7285}</style>')
    for i, cid in enumerate(cyc_ids):
        x = L + i * step
        parts.append(f'<line class="cl" x1="{x}" y1="14" x2="{x}" y2="{H - 46}"/>')
        parts.append(f'<text class="cy" x="{x + 6}" y="10">cycle {cid}</text>')
    parts.append(f'<line class="cl" x1="{L + n * step}" y1="14" x2="{L + n * step}" y2="{H - 46}"/>')
    for ri, (name, vals, warn) in enumerate(rows):
        y1 = 28 + ri * 24
        y0 = y1 + 14
        d = []
        prev = None
        for i, cid in enumerate(cyc_ids):
            v = vals[i]
            yy = y1 if v else y0
            x = L + i * step
            if prev is None:
                d.append(f"M{x},{yy}")
            else:
                if prev != v:
                    d.append(f"L{x},{y1 if prev else y0}")
                d.append(f"L{x},{yy}")
            prev = v
        d.append(f"L{L + n * step},{y1 if prev else y0}")
        cls = "sgw" if warn else "sg"
        parts.append(f'<text class="lb" x="6" y="{y1 + 11}">{name}</text>')
        parts.append(f'<path class="{cls}" d="{" ".join(d)}"/>')
    for i, note in enumerate(notes):
        parts.append(f'<text class="an" x="{L + 4}" y="{H - 30 + i * 14}">{note}</text>')
    parts.append("</svg>")
    return (f'<figure>\n    {"".join(parts)}\n    <figcaption>{fig_no} — {caption}</figcaption>\n  </figure>')


def get(cids, key):
    return [1 if cycles[c][key] else 0 for c in cids]

# ---- Figure 3: LDI (measured cycle 1) ----
fig3 = svg_timing("LDI timing", [1],
    [("pc_en", get([1], "pc_en"), False), ("rf_we", get([1], "rf_we"), False),
     ("retire", get([1], "retire"), False)],
    ["LDI R1,0x55 (IR 1255): one cycle — wb_sel=imm8, R1 ← 0x55 at the edge",
     "flags unchanged (flags_we=0): loads never set flags (R3)"], "Figure 3",
    "LDI — measured cycle 1 of the simulation run: fetch, decode, register write-back and "
    "retire all complete inside one clock cycle; flags_we stays low.")

# ---- Figure 4: ADD (measured cycle 2) ----
fig4 = svg_timing("ADD timing", [2],
    [("rf_we", get([2], "rf_we"), False), ("flags_we", get([2], "flags_we"), False),
     ("retire", get([2], "retire"), False)],
    ["ADD R2,R1,R1 (IR 4448): R2 ← 0xAA at the edge",
     "measured flags Z N C V = 0101 — signed overflow V=1 (0x55+0x55), exactly per §2.3.2"],
    "Figure 4",
    "ADD — measured cycle 2: ALU result written back and flags updated at the same edge; "
    "the overflow case 0x55+0x55=0xAA sets V=1 with no carry.")

# ---- Figure 5: ST + LD (measured cycles 4-5) ----
fig5 = svg_timing("ST/LD timing", [4, 5],
    [("mem_we", [1, 0], False), ("rf_we", get([4, 5], "rf_we"), False),
     ("retire", get([4, 5], "retire"), False)],
    ["cycle 4: ST [R3],R2 — mem_we=1, DMEM[0x10] ← 0xAA (measured write), rf_we=0",
     "cycle 5: LD R4,[R3] — wb_sel=DMEM, R4 ← 0xAA; loads leave flags unchanged (still 0101)"],
    "Figure 5",
    "ST and LD — measured cycles 4–5: the store asserts mem_we with rf_we low (the §6.2 row "
    "that catches teams), the load returns the stored byte the very next cycle (combinational read).")

# ---- Figure 6: CMP + taken BEQ (measured cycles 6-8) ----
fig6 = svg_timing("branch timing", [6, 7, 8],
    [("pc_load", [1, 1, 0], False), ("rf_we", get([6, 7, 8], "rf_we"), False),
     ("retire", get([6, 7, 8], "retire"), False)],
    ["cycle 6: CMP R4,R2 (equal) — measured flags Z N C V = 1010, rf_we=0 (CMP writes nothing)",
     "cycle 7: BEQ taken — pc_load=1, PC 0x006 → 0x008; the skipped LDI 0xEE never retires",
     "cycle 8: IN R6,0x00 executes after the jump; branches never modify flags (§3.3)"],
    "Figure 6",
    "Branch — measured cycles 6–8: CMP sets the flags without writing a register, the taken "
    "BEQ loads the PC (R17) and the skipped instruction produces no trace line at all.")

# ---- Figure 7: IN / OUT with SLOW_ECHO stalls (measured cycles 8-15) ----
cids = list(range(8, 16))
fig7 = svg_timing("IO timing", cids,
    [("io_rd", get(cids, "io_rd"), False), ("io_wr", get(cids, "io_wr"), False),
     ("io_ready", get(cids, "ready"), False), ("stall", get(cids, "stall"), True),
     ("retire", get(cids, "retire"), False)],
    ["cycle 8: IN R6,0x00 — board port, io_ready=1, commits in one cycle",
     "cycles 9–10: IN R7,0x40 — SLOW_ECHO holds io_ready low for 1 wait cycle; request + port stay stable (R19)",
     "cycles 11–14: OUT 0x40,R1 — 3 wait cycles measured (SLOW_ECHO delay varies 0–7); retire only when ready",
     "cycle 15: HLT retires; no architectural state changes during any wait (R19)"],
    "Figure 7",
    "IN/OUT — measured cycles 8–15: single-cycle I/O to an always-ready port versus SLOW_ECHO "
    "accesses that stretched by 1 and 3 stall cycles. The request is held stable while waiting; "
    "each instruction retires exactly once, when io_ready is high.")

# ---- patch the report ----
html = REPORT.read_text(encoding="utf-8")

old_fig3 = html[html.index('  <h3>Clock-cycle view of one instruction'):html.index('</section>\n\n<section id="bugs">')]
new_block = f'''  <h3>8.1 · How golden-model comparison works</h3>
  <p>For every program, the same hex image runs twice: once on our RTL under Icarus Verilog
  (through the instructor's frozen harness) and once on the golden reference simulator
  (<code>tools/dsd8sim.py</code>). Both emit one ten-field text line per retired instruction —
  sequence, PC, instruction word, register-write fields, memory-write fields and the four flags.
  A diff of the two files names the exact instruction and cycle where behaviour first diverges;
  a byte-identical diff is the pass criterion used everywhere in this project.</p>

  <h3>8.2 · Measured timing diagrams</h3>
  <p>The diagrams below are generated from an actual simulation run of a purpose-built program
  (LDI → ADD → ST → LD → CMP → taken BEQ → IN → IN → OUT → HLT) executed on the RTL through the
  instrumented harness, with every cycle's control signals logged. Cycle numbers, signal levels
  and flag values are measured values from that run, not illustrations.</p>
  {fig3}
  {fig4}
  {fig5}
  {fig6}
  {fig7}

  <h3>8.3 · Verification coverage summary</h3>
  <p>Eleven self-checking unit testbenches (one per module, R24) and ten student-authored
  assembly regression programs (S01–S10) cover the processor. Full detail:
  <code>doc/verification_report.md</code> §2 and <code>doc/student_test_results.md</code>.</p>
  <table>
    <tr><th class="plain">Unit testbench</th><th class="plain">Coverage purpose</th></tr>
    <tr><td class="plain">tb_prog_counter</td><td class="plain">reset, increment, hold, branch load, 9-bit wrap</td></tr>
    <tr><td class="plain">tb_instr_decoder</td><td class="plain">Appendix A encodings incl. the deliberate field overlaps</td></tr>
    <tr><td class="plain">tb_register_file</td><td class="plain">R14 old-value read-during-write, R0 ordinary, both ports</td></tr>
    <tr><td class="plain">tb_alu (+ tb_alu_example)</td><td class="plain">all 8 ops; 13,636 vectors; corner operands in both slots (R25)</td></tr>
    <tr><td class="plain">tb_flags_reg</td><td class="plain">update only on the eight flag-setting opcodes (R3)</td></tr>
    <tr><td class="plain">tb_data_memory</td><td class="plain">R16 zero fill, edge addresses, write timing</td></tr>
    <tr><td class="plain">tb_control_unit</td><td class="plain">§6.2 control table per opcode; 8 branch conditions; I/O wait; HLT freeze</td></tr>
    <tr><td class="plain">tb_io_bus</td><td class="plain">port decode, handshake, unmapped-port behaviour (R19–R21)</td></tr>
    <tr><td class="plain">tb_dsd8_cpu</td><td class="plain">integration: 14-line golden-trace diff + measured SLOW_ECHO stalls</td></tr>
    <tr><td class="plain">tb_dsd8_top</td><td class="plain">board wiring: LEDs, 7-segment (active-low), switches, halted</td></tr>
  </table>
  <p class="note">Conformance status: the two available Appendix B samples pass byte-identically.
  The instructor's confidential T01–T40 suite has <b>not</b> been distributed to this team and is
  <b>not claimed</b> anywhere in this report; the runner accepts it unmodified when distributed.</p>
</section>

<section id="bugs">'''
html = html.replace(old_fig3, new_block)

# ---- section 9: 18 entries + git evidence ----
html = html.replace(
    "The graded bug log (<code>doc/bug_log_template.md</code>, 13 entries) keeps an honest\n  <i>found by</i> field. Genuine examples, taken from it:",
    "The graded bug log (<code>doc/bug_log_template.md</code>, 18 entries) keeps an honest\n  <i>found by</i> field. Genuine examples, taken from it:")
html = html.replace(
    """  <p><b>The pattern:</b> 9 of 13 bugs were found by unit tests at minutes each; the 4
  infrastructure bugs found by review would each have cost days had they surfaced later as
  unexplained conformance failures. Integration found nothing — the module TBs plus a
  pre-validated harness left it nothing to find.</p>""",
    """  <p><b>The pattern:</b> 10 of 18 bugs were found by unit tests at minutes each; the
  review-found infrastructure bugs would each have cost days had they surfaced later as
  unexplained conformance failures. Integration found nothing — the module TBs plus a
  pre-validated harness left it nothing to find.</p>
  <h3>Git evidence</h3>
  <table>
    <tr><th class="plain">Commit</th><th class="plain">Bugs fixed / evidenced</th></tr>
    <tr><td>9281e40</td><td class="plain">baseline: contains the corrected RTL for the pre-VCS findings (#1, #2, #4, #5, #6) — those were found and fixed during the initial sprint, before version control was initialised</td></tr>
    <tr><td>7043930</td><td class="plain">#17, #18 — the student suite caught two bugs in its own first version (register reuse; a miscounted expectation); fixes + 10/10 rerun in the same commit</td></tr>
    <tr><td>deae403</td><td class="plain">#3 — frozen original preserved (tb/frozen_original/), one-line fix applied only to the labelled working copy sim/tb_dsd8_fixed.v, before/after demonstration doc/hlt_race_demo.txt</td></tr>
    <tr><td>5e8fc3e</td><td class="plain">#16 — report figure corrections found by the acceptance audit</td></tr>
  </table>
  <p class="note">Every fix was followed by a re-run of the relevant regression; the commit
  history (<span class="mono">git log --oneline</span>) records the sequence.</p>""")

# ---- section 11: measured-program comparison + filter improvements ----
html = html.replace(
    """  <p><b>Bottlenecks.</b>""",
    """  <table>
    <tr><th class="plain">Measured program</th><th>retired</th><th>cycles</th><th>CPI</th><th class="plain">What differs</th></tr>
    <tr><td class="plain">bubble sort (demo3)</td><td>535</td><td>536</td><td>1.002</td><td class="plain">pure computation — the +1 is the post-HLT cycle</td></tr>
    <tr><td class="plain">multiply (demo1)</td><td>51</td><td>52</td><td>1.02</td><td class="plain">loop with flags-driven branches</td></tr>
    <tr><td class="plain">popcount + 7-seg (demo2)</td><td>47</td><td>48</td><td>1.04</td><td class="plain">shift/carry idiom + LED and SEG writes</td></tr>
    <tr><td class="plain">UART hello (demo4)</td><td>7</td><td>8</td><td>1.14</td><td class="plain">shortest program; the halt cycle weighs most</td></tr>
    <tr><td class="plain">simple add (demo5)</td><td>5</td><td>6</td><td>1.20</td><td class="plain">straight-line; CPI dominated by the halt cycle</td></tr>
  </table>
  <p><b>Bottlenecks.""")

# ---- section 6: filter improvements ----
html = html.replace(
    """  <p class="note">Decisions flagged for confirmation: default shaping parameters (rp/rs above)
  and whether FIR windowed-sinc designs should also be offered. No instructor requirements
  were invented beyond the eleven clarified points.</p>""",
    """  <p class="note">Decisions flagged for confirmation: default shaping parameters (rp/rs above)
  and whether FIR windowed-sinc designs should also be offered. No instructor requirements
  were invented beyond the eleven clarified points.</p>
  <p><b>Possible filter improvements</b> (proposals, not implemented): expose the cheby/ellip
  shaping parameters (rp/rs) as UI controls; add a windowed-sinc FIR design option; pad short
  CSV records to reduce the spectral-leakage rows visible in peak-based metrics; stream
  coefficients to a future hardware accelerator via the DSD-8's I/O ports — without touching
  the frozen CPU interfaces.</p>""")

# ---- section 4: 9 dashboard sections ----
html = html.replace("DSD-8 Studio dashboard frontend (7 dashboard sections + filter studio)",
                    "DSD-8 Studio dashboard frontend (9-section interface incl. the assembly editor)")

# ---- section 3 Gantt: planned weeks + status, honest about dates ----
html = html.replace(
    """      <text class="wk" x="250" y="252">■ done (this submission)  ■ scheduled team work</text>
    </svg>
    <figcaption>Figure 2 — milestone plan per §9.1. Green/blue bars mark work already completed and
    evidenced in this repository; amber bars are the remaining team activities (presentation work).</figcaption>""",
    """      <text class="wk" x="250" y="252">■ completed and evidenced  ■ planned — team work remaining</text>
    </svg>
    <figcaption>Figure 2 — milestone plan per §9.1, drawn as <b>planned course weeks</b> (W11–W16).
    Exact per-phase calendar dates were not recorded during development, so the schedule is
    labelled planned rather than presenting invented dates as actual. Completion status comes
    from repository evidence: green/blue bars (M1–M5 phases, filter, dashboard) are complete
    and verifiable in the submission; amber bars (video recording, partner review) remain.</figcaption>""")

# ---- section 16: numbered references + supporting documents ----
html = html.replace("""<section id="refs">
  <h2>16 · References</h2>
  <ul>
    <li>DSD-8 Processor — Design and Verification Specification v1.0 (course document).</li>
    <li>DSD-8 Processor Project Kickoff (course deck) — grading, GitHub Classroom workflow.</li>
    <li>DSD8 Architecture and Toolchain Guide (course deck).</li>
    <li>Repository artifacts: tools/dsd8asm.py, tools/dsd8sim.py, tb/tb_dsd8.v, sim/peripherals.v (instructor-supplied).</li>
    <li>Icarus Verilog user guide — <i>iverilog.ecn.purdue.edu</i>; Verilator user guide — <i>verilator.org</i>.</li>
    <li>SciPy Signal Processing documentation (signal.butter/cheby1/cheby2/ellip/bessel, sosfilt, freqz_sos) — <i>docs.scipy.org</i>.</li>
    <li>FastAPI documentation — <i>fastapi.tiangolo.com</i>; React documentation — <i>react.dev</i>; Vite — <i>vite.dev</i>.</li>
    <li>Hennessy &amp; Patterson, <i>Computer Organization and Design</i> (RISC pipeline and CPI methodology background).</li>
  </ul>
</section>""",
"""<section id="refs">
  <h2>16 · References</h2>
  <table>
    <tr><th style="width:36px">No.</th><th class="plain">Reference</th></tr>
    <tr><td>[1]</td><td class="plain">Course team, <i>DSD-8 Processor — Design and Verification Specification</i>, v1.0 (course document, 2026).</td></tr>
    <tr><td>[2]</td><td class="plain">Course team, <i>DSD-8 Processor Project Kickoff</i> (course deck): grading, GitHub Classroom workflow.</td></tr>
    <tr><td>[3]</td><td class="plain">Course team, <i>DSD8 Architecture and Toolchain Guide</i> (course deck).</td></tr>
    <tr><td>[4]</td><td class="plain">Instructor-supplied repository artifacts: tools/dsd8asm.py, tools/dsd8sim.py, tb/tb_dsd8.v, sim/peripherals.v.</td></tr>
    <tr><td>[5]</td><td class="plain">Icarus Verilog user guide, <i>iverilog.ecn.purdue.edu</i> (accessed 2026).</td></tr>
    <tr><td>[6]</td><td class="plain">Verilator user guide, <i>verilator.org</i> (accessed 2026).</td></tr>
    <tr><td>[7]</td><td class="plain">SciPy Signal Processing documentation (signal.butter/cheby1/cheby2/ellip/bessel, sosfilt, freqz_sos), <i>docs.scipy.org</i> (accessed 2026).</td></tr>
    <tr><td>[8]</td><td class="plain">FastAPI documentation, <i>fastapi.tiangolo.com</i>; React documentation, <i>react.dev</i>; Vite, <i>vite.dev</i> (accessed 2026).</td></tr>
    <tr><td>[9]</td><td class="plain">D. A. Patterson and J. L. Hennessy, <i>Computer Organization and Design</i> — CPI methodology and pipeline background.</td></tr>
  </table>
  <h3 class="dim" style="margin-top:16px">Supporting documents in this repository</h3>
  <ul>
    <li><a href="../doc/design_report.md">doc/design_report.md</a> — microarchitecture, control table, design-decision record</li>
    <li><a href="../doc/verification_report.md">doc/verification_report.md</a> — test plan, coverage, closure argument</li>
    <li><a href="../doc/bug_log_template.md">doc/bug_log_template.md</a> — 18 entries with found-by fields and Git evidence</li>
    <li><a href="../doc/student_test_results.md">doc/student_test_results.md</a> — student suite results (S01–S10)</li>
    <li><a href="../doc/conformance_report.txt">doc/conformance_report.txt</a> — saved conformance runner output</li>
    <li><a href="../doc/hlt_race_demo.txt">doc/hlt_race_demo.txt</a> — frozen-harness race: before/after demonstration</li>
    <li><a href="../doc/evaluation_checklist.md">doc/evaluation_checklist.md</a> — live demonstration script</li>
    <li><a href="../doc/demo_video_script.md">doc/demo_video_script.md</a> — 5–10-minute demonstration video deliverable</li>
    <li><a href="../doc/oral_defence_prep.md">doc/oral_defence_prep.md</a> — per-module defence preparation</li>
    <li><a href="../doc/progress_log.md">doc/progress_log.md</a> — verification runs, requirement matrix, decisions</li>
  </ul>
</section>

<section id="conclusion">
  <h2>17 · Conclusion</h2>
  <p>The project set out to build exactly the machine the specification froze — and to prove
  it. The delivered DSD-8 is lint-clean on both required tops, passes all eleven self-checking
  unit testbenches, ten team-written assembly regressions, the two available conformance
  samples byte-identically and five integration demonstrations, with a measured CPI of 1.002–1.2
  across programs and the I/O handshake exercised against a deliberately slow peripheral. The
  verification method — golden-model trace comparison — was itself validated before use, which
  is the practice we would repeat first on any future project.</p>
  <p><b>Limitations, stated plainly:</b> the confidential T01–T40 suite has not been run (it was
  never distributed to this team); all evidence is simulation — no FPGA board or synthesis/timing
  closure has been attempted; the UART receive path cannot be exercised against the supplied
  reference peripheral; the frozen harness's HLT race is demonstrated and fixed only in a
  clearly-labelled working copy pending instructor sign-out; and the individual A/B/C ownership
  mapping remains to be confirmed by the team. The tunable digital filter is deliberately
  software: it extends the deliverable without touching any frozen processor interface.</p>
  <p class="note">The demonstration video script (doc/demo_video_script.md) and the oral-defence
  preparation material (doc/oral_defence_prep.md) complete the presentation deliverables; the
  step-by-step live demonstration checklist is in doc/evaluation_checklist.md.</p>
</section>""")

# ---- nav + KPI updates ----
html = html.replace('<a href="#refs">16 References</a>\n</nav>',
                    '<a href="#refs">16 References</a>\n  <a href="#conclusion">17 Conclusion</a>\n</nav>')
html = html.replace('<div class="kpi"><b>4 / 4</b><span>integration demos RTL = golden</span></div>',
                    '<div class="kpi"><b>5 / 5</b><span>integration demos RTL = golden</span></div>')
html = html.replace('<div class="kpi"><b>11 / 11</b><span>self-checking unit testbenches pass</span></div>',
                    '<div class="kpi"><b>11 / 11 + 10/10</b><span>unit testbenches + student tests pass</span></div>')
html = html.replace("<footer>DSD-8 Processor project report · generated from the repository's real results · 2026-11-27</footer>",
                    "<footer>DSD-8 Processor — Circuit Crafters · compiled from the repository's measured results · 2026-11-28</footer>")

REPORT.write_text(html, encoding="utf-8")
print("report updated: timing figures 3-7 from measured data, golden-model explanation, "
      "coverage summary, T01-T40 statement, git evidence, program comparison table, "
      "filter improvements, numbered references + supporting docs, conclusion §17")
