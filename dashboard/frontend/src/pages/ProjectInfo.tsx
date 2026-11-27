import React from 'react'

// Project Information — team, delegation, milestones, documentation map.
export function ProjectInfoPage() {
  return (
    <>
      <div className="panel">
        <h3>Team — Circuit Crafters</h3>
        <table><tbody>
          <tr><td className="plain">Khan Muhammad</td></tr>
          <tr><td className="plain">Ali Hyder Khan</td></tr>
          <tr><td className="plain">Mohsin Ali Raza</td></tr>
        </tbody></table>
        <h3 className="dim" style={{ marginTop: 14 }}>Module ownership (specification §4.2)</h3>
        <table>
          <thead><tr><th>Role</th><th className="plain">Modules</th><th className="plain">Responsibility</th></tr></thead>
          <tbody>
            <tr><td>Member A — Fetch</td><td className="plain">prog_counter · instr_memory · instr_decoder</td><td className="plain">9-bit PC, program ROM, field extraction</td></tr>
            <tr><td>Member B — Datapath</td><td className="plain">register_file · alu · flags_reg</td><td className="plain">registers, ALU + flags, their testbenches</td></tr>
            <tr><td>Member C — Memory/IO/Control</td><td className="plain">data_memory · control_unit · io_bus</td><td className="plain">RAM + zero-clear, FSM + retirement, port decode + handshake</td></tr>
            <tr><td>Shared</td><td className="plain">dsd8_cpu · dsd8_top</td><td className="plain">integration, trace outputs, board top level</td></tr>
          </tbody>
        </table>
        <div className="note pending" style={{ background: '#fff3bf', borderColor: '#ffe066' }}>
          PENDING — to be confirmed by the team: which team member holds the A / B / C role.
          The specification requires the mapping in writing at milestone M1; it is deliberately
          not guessed here. Shared work actually performed on this repository (integration,
          verification infrastructure, documentation, this dashboard) is recorded in the git
          history and bug log.
        </div>
      </div>

      <div className="panel">
        <h3>Milestones (specification §9.1)</h3>
        <table>
          <thead><tr><th>ID</th><th className="plain">Deliverable</th><th>Status here</th></tr></thead>
          <tbody>
            <tr><td>M1</td><td className="plain">ownership + block diagram + control table + CI-equivalent regression</td><td className="plain">done (lint.sh / run_*.py)</td></tr>
            <tr><td>M2</td><td className="plain">datapath modules + unit testbenches + ALU random test</td><td className="plain">done (11/11)</td></tr>
            <tr><td>M3</td><td className="plain">core integrated and fetching; trace format correct</td><td className="plain">done</td></tr>
            <tr><td>M4</td><td className="plain">conformance groups passing; bug log populated</td><td className="plain">done for available tests</td></tr>
            <tr><td>M5</td><td className="plain">all tests passing; verification report; partner review</td><td className="plain">reports done; partner review pending</td></tr>
            <tr><td>M6</td><td className="plain">final repository, report, demonstration, oral defence</td><td className="plain">this submission</td></tr>
          </tbody>
        </table>
      </div>

      <div className="panel">
        <h3>Documentation map</h3>
        <table>
          <thead><tr><th className="plain">Document</th><th className="plain">Contents</th></tr></thead>
          <tbody>
            <tr><td className="plain">doc/design_report.md</td><td className="plain">microarchitecture, control table, 8-entry design-decision record</td></tr>
            <tr><td className="plain">doc/verification_report.md</td><td className="plain">test plan, coverage, ALU evidence, closure argument</td></tr>
            <tr><td className="plain">doc/bug_log_template.md</td><td className="plain">every bug with an honest found-by field (incl. the frozen-harness race)</td></tr>
            <tr><td className="plain">doc/student_test_results.md</td><td className="plain">generated result table for the student-authored suite</td></tr>
            <tr><td className="plain">doc/conformance_report.txt</td><td className="plain">saved output of the conformance runner</td></tr>
            <tr><td className="plain">doc/hlt_race_demo.txt</td><td className="plain">Bug #3 before/after demonstration (frozen vs fixed harness)</td></tr>
            <tr><td className="plain">doc/evaluation_checklist.md</td><td className="plain">step-by-step live demonstration script</td></tr>
            <tr><td className="plain">doc/demo_video_script.md / doc/oral_defence_prep.md</td><td className="plain">video plan and per-module defence material</td></tr>
            <tr><td className="plain">report/index.html</td><td className="plain">the instructor's web-page report (16 topics)</td></tr>
            <tr><td className="plain">doc/progress_log.md</td><td className="plain">working log: verification runs, requirement matrix, decisions</td></tr>
          </tbody>
        </table>
        <h3 className="dim" style={{ marginTop: 14 }}>Tool chain</h3>
        <p className="note">Icarus Verilog 14.0 (all RTL simulation) · Verilator 5.050 (lint gate)
        · instructor-supplied dsd8asm.py / dsd8sim.py (assembler + golden model) ·
        numpy/scipy (the software digital filter) · FastAPI + React/TypeScript (this dashboard,
        driving real iverilog runs). ModelSim and EDA Playground were not used.</p>
      </div>
    </>
  )
}
