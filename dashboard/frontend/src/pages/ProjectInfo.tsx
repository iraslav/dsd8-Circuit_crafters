import React from 'react'

// About Project — a professional, self-contained project summary: objectives,
// specifications, architecture and module descriptions, ISA overview,
// verification methodology, the software filter note, team and
// responsibilities, how to run the demonstration, and the documentation map.
export function ProjectInfoPage() {
  return (
    <>
      <div className="panel">
        <h3>DSD-8 Processor — Circuit Crafters</h3>
        <p style={{ marginTop: 0 }}>
          An 8-bit Harvard microprocessor implemented in Verilog HDL to the course-wide frozen
          specification, verified against the instructor's golden reference simulator, and
          demonstrated through this interactive dashboard — with a software tunable digital
          filter as an additional feature.
        </p>
        <h3 className="dim">Objectives</h3>
        <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
          <li>Implement the complete frozen DSD-8 specification in synthesizable Verilog.</li>
          <li>Prove correctness by comparing the real RTL simulation against the golden reference model — never claim a test passed unless it was executed.</li>
          <li>Provide a live demonstration application: write or select assembly, run it on the actual processor, and observe execution cycle by cycle.</li>
          <li>Expose the microarchitecture (Architecture, Execution, Components, Performance) with data from one shared simulation run.</li>
          <li>Add a tunable digital filter as a clearly-labelled software (SciPy) feature, separate from the processor hardware.</li>
        </ul>
      </div>

      <div className="panel">
        <h3>Processor specifications</h3>
        <table>
          <thead><tr><th className="plain">Item</th><th className="plain">Value</th></tr></thead>
          <tbody>
            <tr><td>Datapath width</td><td className="plain">8-bit</td></tr>
            <tr><td>Registers</td><td className="plain">R0–R7, two combinational read ports, one synchronous write port (R18)</td></tr>
            <tr><td>Instruction memory</td><td className="plain">512 × 16, loaded via $readmemh</td></tr>
            <tr><td>Data memory</td><td className="plain">256 × 8, zero-filled at time 0 (never-written locations read 0x00)</td></tr>
            <tr><td>I/O</td><td className="plain">256 ports, io_ready handshake, I/O wait stretch (no port can stall forever)</td></tr>
            <tr><td>Flags</td><td className="plain">Z N C V — updated only by ADD SUB AND OR XOR SHL SHR CMP; C=1 after SUB/CMP means no borrow</td></tr>
            <tr><td>Microarchitecture</td><td className="plain">single-cycle core with I/O wait stretch; one instruction retires per cycle (CPI ≈ 1)</td></tr>
            <tr><td>Verification</td><td className="plain">11 unit testbenches · frozen conformance harness vs golden model · student suite · 12,136 ALU vectors · lint</td></tr>
          </tbody>
        </table>
      </div>

      <div className="panel">
        <h3>Architecture &amp; module descriptions</h3>
        <p className="dim" style={{ fontSize: 13, margin: '0 0 8px' }}>
          Harvard organization: fetch from instruction memory, decode, execute in one cycle.
          Live views of all nine modules are in <b>Architecture</b> (block diagram),
          <b> Components</b> (module explorer) and <b>Execution</b> (waveform).
        </p>
        <table>
          <thead><tr><th>Module</th><th className="plain">Role</th></tr></thead>
          <tbody>
            <tr><td>prog_counter</td><td className="plain">9-bit PC: increments on commit, loads branch targets, freezes on HLT or I/O wait</td></tr>
            <tr><td>instr_memory</td><td className="plain">512 × 16 program ROM, combinational read</td></tr>
            <tr><td>instr_decoder</td><td className="plain">unconditional field extraction (opcode, rd, rs1, rs2, imm8, addr9, cond, port, io_dir)</td></tr>
            <tr><td>register_file</td><td className="plain">eight 8-bit registers; reading and writing the same register in one cycle returns the old value</td></tr>
            <tr><td>alu</td><td className="plain">one shared 9-bit adder for ADD/SUB/CMP, logic and shifts with carry</td></tr>
            <tr><td>flags_reg</td><td className="plain">Z N C V condition codes, written only by the eight ALU opcodes</td></tr>
            <tr><td>control_unit</td><td className="plain">control word + branch decision + I/O wait stretch; combinational retire in the commit cycle</td></tr>
            <tr><td>data_memory</td><td className="plain">256 × 8 RAM, combinational read, synchronous write</td></tr>
            <tr><td>io_bus</td><td className="plain">port decode, on-board peripherals, io_ready handshake</td></tr>
          </tbody>
        </table>
      </div>

      <div className="panel">
        <h3>Instruction set overview (16 opcodes)</h3>
        <table>
          <thead><tr><th>Op</th><th>Mnemonic</th><th className="plain">Format</th><th className="plain">Flags</th></tr></thead>
          <tbody>
            <tr><td>0x0</td><td>NOP</td><td className="plain">—</td><td className="plain">unchanged</td></tr>
            <tr><td>0x1</td><td>LDI</td><td className="plain">rd, imm8</td><td className="plain">unchanged</td></tr>
            <tr><td>0x2</td><td>LD</td><td className="plain">rd, [rs1]</td><td className="plain">unchanged</td></tr>
            <tr><td>0x3</td><td>ST</td><td className="plain">[rs1], rd</td><td className="plain">unchanged</td></tr>
            <tr><td>0x4</td><td>ADD</td><td className="plain">rd, rs1, rs2</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0x5</td><td>SUB</td><td className="plain">rd, rs1, rs2</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0x6</td><td>AND</td><td className="plain">rd, rs1, rs2</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0x7</td><td>OR</td><td className="plain">rd, rs1, rs2</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0x8</td><td>XOR</td><td className="plain">rd, rs1, rs2</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0x9</td><td>SHL</td><td className="plain">rd, rs1 (shift through carry)</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0xA</td><td>SHR</td><td className="plain">rd, rs1 (shift through carry)</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0xB</td><td>CMP</td><td className="plain">rs1, rs2 (like SUB without write-back)</td><td className="plain">Z N C V updated</td></tr>
            <tr><td>0xC</td><td>JMP</td><td className="plain">addr9</td><td className="plain">unchanged</td></tr>
            <tr><td>0xD</td><td>Bcc</td><td className="plain">BEQ BNE BCS BCC BMI BPL BVS BVC · addr9</td><td className="plain">unchanged</td></tr>
            <tr><td>0xE</td><td>IO</td><td className="plain">IN rd, port · OUT port, rd</td><td className="plain">unchanged (may stretch cycles)</td></tr>
            <tr><td>0xF</td><td>HLT</td><td className="plain">halts the processor (trace history stays inspectable)</td><td className="plain">unchanged</td></tr>
          </tbody>
        </table>
        <p className="note">Division has no hardware opcode — the demonstration library shows it
        as a repeated-subtraction software routine (D04), which is what the ISA actually supports.</p>
      </div>

      <div className="panel">
        <h3>Team — Circuit Crafters</h3>
        <table><tbody>
          <tr><td className="plain">Khan Muhammad</td></tr>
          <tr><td className="plain">Ali Hyder Khan</td></tr>
          <tr><td className="plain">Mohsin Ali Raza</td></tr>
        </tbody></table>
        <h3 className="dim" style={{ marginTop: 14 }}>Module responsibilities (specification §4.2)</h3>
        <table>
          <thead><tr><th>Role</th><th className="plain">Modules</th><th className="plain">Responsibility</th></tr></thead>
          <tbody>
            <tr><td>Member A — Fetch</td><td className="plain">prog_counter · instr_memory · instr_decoder</td><td className="plain">9-bit PC, program ROM, field extraction</td></tr>
            <tr><td>Member B — Datapath</td><td className="plain">register_file · alu · flags_reg</td><td className="plain">registers, ALU + flags, their testbenches</td></tr>
            <tr><td>Member C — Memory / I/O / Control</td><td className="plain">data_memory · control_unit · io_bus</td><td className="plain">RAM + zero-clear, FSM + retirement, port decode + handshake</td></tr>
            <tr><td>Shared</td><td className="plain">dsd8_cpu · dsd8_top</td><td className="plain">integration, trace outputs, board top level</td></tr>
          </tbody>
        </table>
        <div className="note" style={{ background: '#fff8e1', border: '1px solid #f5e1a4', borderRadius: 8, padding: '8px 12px' }}>
          Pending — to be confirmed by the team at the oral defence: which member holds the
          A / B / C role. The specification requires this in writing at milestone M1; it is
          deliberately not guessed here.
        </div>
      </div>

      <div className="panel">
        <h3>Verification methodology</h3>
        <p style={{ marginTop: 0 }}>Four independent layers, all executed live from the
        <b> Verification</b> page: <b>(1)</b> eleven self-checking unit testbenches, one per
        module; <b>(2)</b> the instructor's frozen conformance harness diffed byte-for-byte
        against the golden Python simulator; <b>(3)</b> a ten-program student-authored suite with
        documented expected values; <b>(4)</b> constrained-random ALU verification (12,136
        vectors) plus a lint gate on both required simulation tops. The confidential T01–T40
        instructor suite has not been distributed and is not claimed anywhere.</p>
      </div>

      <div className="panel">
        <h3>Tunable digital filter — additional software feature</h3>
        <p style={{ marginTop: 0 }}>A clearly-separated SciPy feature inside the dashboard (not
        processor hardware): IIR design (Butterworth, Chebyshev, elliptic, Bessel) in
        second-order sections, optional zero-phase filtering, frequency response, FFT comparison
        and measured attenuation. The <b>Digital Filter</b> page documents what each option does.</p>
      </div>

      <div className="panel">
        <h3>Technologies</h3>
        <table>
          <thead><tr><th className="plain">Tool</th><th className="plain">Role</th></tr></thead>
          <tbody>
            <tr><td className="plain">Icarus Verilog 12.0</td><td className="plain">all RTL simulation: unit testbenches, frozen conformance harness, dashboard instrumentation</td></tr>
            <tr><td className="plain">Verilator 5.050</td><td className="plain">lint gate (no inferred latches; clean for both required tops)</td></tr>
            <tr><td className="plain">dsd8asm.py / dsd8sim.py (instructor)</td><td className="plain">the assembler and golden reference simulator every result is checked against</td></tr>
            <tr><td className="plain">numpy / scipy</td><td className="plain">the tunable digital filter engine (SOS IIR design, filtfilt, FFT)</td></tr>
            <tr><td className="plain">FastAPI · React · TypeScript</td><td className="plain">this dashboard, driving real iverilog runs</td></tr>
            <tr><td className="plain">VS Code · Git</td><td className="plain">editing and milestone-tagged version control</td></tr>
          </tbody>
        </table>
        <p className="note">ModelSim and EDA Playground were course options but were not used —
        all simulation ran locally under Icarus Verilog.</p>
      </div>

      <div className="panel">
        <h3>How to run and demonstrate</h3>
        <table>
          <thead><tr><th>#</th><th className="plain">Step</th></tr></thead>
          <tbody>
            <tr><td>1</td><td className="plain">Start the backend: <span className="mono">cd dashboard/backend &amp;&amp; python -m uvicorn main:app --port 8010</span>, then open <span className="mono">http://127.0.0.1:8010</span></td></tr>
            <tr><td>2</td><td className="plain"><b>Overview</b> — Demonstration Center: pick any of the 17 library programs, see its purpose and expected result, press Assemble &amp; Run</td></tr>
            <tr><td>3</td><td className="plain"><b>Assembly</b> — write or edit a program (examples included), assemble with full diagnostics, run on the RTL</td></tr>
            <tr><td>4</td><td className="plain"><b>Architecture</b> — step/play through cycles in the block diagram; click components to inspect them</td></tr>
            <tr><td>5</td><td className="plain"><b>Execution</b> — digital waveform of the real signals, step by cycle or by instruction, click a waveform column to jump</td></tr>
            <tr><td>6</td><td className="plain"><b>Components</b> / <b>Performance</b> — module explorer and measured CPI, cycle breakdown and instruction mix</td></tr>
            <tr><td>7</td><td className="plain"><b>Verification</b> — press Re-run all suites: unit + conformance + lint execute live</td></tr>
            <tr><td>8</td><td className="plain"><b>Digital Filter</b> — software feature demo; presets included</td></tr>
            <tr><td>9</td><td className="plain">The written web-page report serves at <span className="mono">http://127.0.0.1:8011</span> (report/index.html)</td></tr>
          </tbody>
        </table>
      </div>

      <div className="panel">
        <h3>Documentation</h3>
        <table>
          <thead><tr><th className="plain">Document</th><th className="plain">Contents</th></tr></thead>
          <tbody>
            <tr><td className="plain">doc/design_report.md</td><td className="plain">microarchitecture, control table, design-decision record</td></tr>
            <tr><td className="plain">doc/verification_report.md</td><td className="plain">test plan, coverage, ALU evidence, closure argument</td></tr>
            <tr><td className="plain">doc/bug_log_template.md</td><td className="plain">every bug with an honest found-by field</td></tr>
            <tr><td className="plain">doc/student_test_results.md</td><td className="plain">generated results for the student-authored suite</td></tr>
            <tr><td className="plain">doc/library_test_results.md</td><td className="plain">17/17 demonstration-library verification results</td></tr>
            <tr><td className="plain">doc/conformance_report.txt</td><td className="plain">saved conformance runner output</td></tr>
            <tr><td className="plain">doc/hlt_race_demo.txt</td><td className="plain">frozen-harness race: before/after demonstration</td></tr>
            <tr><td className="plain">doc/evaluation_checklist.md</td><td className="plain">step-by-step live demonstration script</td></tr>
            <tr><td className="plain">doc/demo_video_script.md · doc/oral_defence_prep.md</td><td className="plain">video plan and defence preparation</td></tr>
            <tr><td className="plain">report/index.html</td><td className="plain">the instructor's web-page report (17 topics)</td></tr>
            <tr><td className="plain">doc/progress_log.md</td><td className="plain">verification runs, requirement matrix, decision log</td></tr>
          </tbody>
        </table>
        <h3 className="dim" style={{ marginTop: 14 }}>References</h3>
        <p className="note" style={{ marginTop: 0 }}>
          Course specification and kickoff decks (DSD-8 v1.0) · Icarus Verilog user guide
          (iverilog.ecn.purdue.edu) · Verilator user guide (verilator.org) · SciPy Signal
          Processing documentation (docs.scipy.org) · FastAPI (fastapi.tiangolo.com) ·
          React (react.dev) · Hennessey &amp; Patterson, <i>Computer Organization and Design</i>.
        </p>
      </div>
    </>
  )
}
