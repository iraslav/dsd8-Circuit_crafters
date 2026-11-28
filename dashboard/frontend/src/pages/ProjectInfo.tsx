import React from 'react'

// About Project — introduction, team, responsibilities, tools, documentation
// map and references. (Milestone detail lives in the design report.)
export function ProjectInfoPage() {
  return (
    <>
      <div className="panel">
        <h3>Introduction</h3>
        <p style={{ marginTop: 0 }}>
          The DSD-8 is an 8-bit Harvard microprocessor specified course-wide: eight
          general-purpose registers, sixteen opcodes, 512×16 instruction memory, 256×8 data
          memory, 256 I/O ports and Z/N/C/V condition flags. Every team implements the same
          frozen architecture and is graded by running identical programs and comparing the
          execution trace against a golden reference simulator. Our implementation is a
          single-cycle core with an I/O wait stretch; its correctness is demonstrated by
          byte-identical traces, eleven self-checking unit testbenches, a ten-program
          student-authored assembly suite and a constrained-random ALU verification.
        </p>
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
        <h3>Tools</h3>
        <table>
          <thead><tr><th className="plain">Tool</th><th className="plain">Role</th></tr></thead>
          <tbody>
            <tr><td className="plain">Icarus Verilog 14.0</td><td className="plain">all RTL simulation: unit testbenches, frozen conformance harness, dashboard instrumentation</td></tr>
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
        <h3>Documentation</h3>
        <table>
          <thead><tr><th className="plain">Document</th><th className="plain">Contents</th></tr></thead>
          <tbody>
            <tr><td className="plain">doc/design_report.md</td><td className="plain">microarchitecture, control table, design-decision record</td></tr>
            <tr><td className="plain">doc/verification_report.md</td><td className="plain">test plan, coverage, ALU evidence, closure argument</td></tr>
            <tr><td className="plain">doc/bug_log_template.md</td><td className="plain">every bug with an honest found-by field</td></tr>
            <tr><td className="plain">doc/student_test_results.md</td><td className="plain">generated results for the student-authored suite</td></tr>
            <tr><td className="plain">doc/conformance_report.txt</td><td className="plain">saved conformance runner output</td></tr>
            <tr><td className="plain">doc/hlt_race_demo.txt</td><td className="plain">frozen-harness race: before/after demonstration</td></tr>
            <tr><td className="plain">doc/evaluation_checklist.md</td><td className="plain">step-by-step live demonstration script</td></tr>
            <tr><td className="plain">doc/demo_video_script.md · doc/oral_defence_prep.md</td><td className="plain">video plan and defence preparation</td></tr>
            <tr><td className="plain">report/index.html</td><td className="plain">the instructor's web-page report (16 topics)</td></tr>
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
