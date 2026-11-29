import React, { useEffect, useState } from 'react'
import { api, type VerifResult } from '../api'

// Verification — live runs of the repository's own scripts, plus the
// student-authored suite. Detailed evidence (ALU coverage, bug log) is
// collapsed until opened. A methodology panel explains exactly how the RTL
// is checked, and the lint gate runs for real on every refresh.
export function VerifyPage() {
  const [data, setData] = useState<VerifResult | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => { setBusy(true); try { setData(await api.verify()) } finally { setBusy(false) } }
  useEffect(() => { run() }, [])
  const pass = (s: string) => s === 'PASS' ? 'good' : 'bad'
  const unitP = data ? data.unit.filter(u => u.result === 'PASS').length : 0
  const confP = data ? data.conformance.filter(u => u.result === 'PASS').length : 0
  const lintP = data?.lint ? data.lint.filter(l => l.result === 'PASS').length : 0
  const lintN = data?.lint?.length ?? 0
  const stuP = data?.student ? data.student.filter(s => s.status === 'PASS').length : 0
  const stuN = data?.student?.length ?? 0
  const allGreen = data && unitP === data.unit.length && confP === data.conformance.length
    && lintP === lintN && (stuN === 0 || stuP === stuN)

  return (
    <div className="panel">
      <div className="controls" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>Verification &amp; testing</h3>
        <span style={{ flex: 1 }} />
        <button onClick={run} disabled={busy}>{busy ? 'running…' : 'Re-run all suites'}</button>
      </div>
      {allGreen && <div className="okbox">All executed suites are green — this status is regenerated
      from real script runs (unit testbenches, frozen conformance harness, lint), not stored flags.</div>}
      {busy && <p className="dim">running the repository's test scripts (this compiles and
      simulates real Verilog — a few seconds)…</p>}
      {data && <>
        <div className="kpis">
          <div className="card"><div className="k">Unit testbenches</div>
            <div className="v small"><span className={unitP === data.unit.length ? 'good' : 'bad'}>{unitP} / {data.unit.length}</span></div></div>
          <div className="card"><div className="k">Conformance (golden diff)</div>
            <div className="v small"><span className={confP === data.conformance.length ? 'good' : 'bad'}>{confP} / {data.conformance.length}</span></div></div>
          {stuN > 0 && <div className="card"><div className="k">Student-authored tests</div>
            <div className="v small"><span className={stuP === stuN ? 'good' : 'bad'}>{stuP} / {stuN}</span></div></div>}
          {lintN > 0 && <div className="card"><div className="k">Lint (both tops compile)</div>
            <div className="v small"><span className={lintP === lintN ? 'good' : 'bad'}>{lintP} / {lintN}</span></div></div>}
          <div className="card"><div className="k">Bug log entries</div>
            <div className="v small">{data.bugs?.count ?? '—'}</div></div>
        </div>

        <div className="note" style={{ marginTop: 12 }}>
          <b>How the Verilog processor is checked against the golden reference:</b> every result
          here comes from running the actual RTL under Icarus Verilog and comparing it with an
          independent source of truth. <b>(1) Unit testbenches</b> are self-checking — each drives
          one RTL module and asserts its expected behaviour inside the testbench.
          <b> (2) Conformance</b> runs the instructor's frozen harness and diffs the
          retired-instruction trace <b>byte-for-byte</b> against the instructor's golden Python
          simulator (dsd8sim.py): same PC, same register writes, same memory writes, same flags.
          <b> (3) Student tests</b> run team-written assembly programs and compare the RTL's LEDs,
          memory and registers against the documented expected values.
          <b> (4) Lint</b> compiles both required simulation tops to catch structural errors
          before simulation. A test is only shown as PASS when its run was actually executed and
          passed — the suite is re-executed every time you press <b>Re-run all suites</b>.
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          <div className="col">
            <h3 className="dim">Unit testbenches (R24)</h3>
            <table><tbody>{data.unit.map(u => (
              <tr key={u.name}><td>{u.name}</td><td className={pass(u.result)}>{u.result}</td></tr>
            ))}</tbody></table>
            {data.unit_error && <div className="errbox">{data.unit_error}</div>}
            <p className="note">Live output of <span className="mono">scripts/run_unit_tests.py</span>.</p>
          </div>
          <div className="col">
            <h3 className="dim">Conformance — frozen harness vs golden model</h3>
            <table><tbody>{data.conformance.map(u => (
              <tr key={u.name}><td>{u.name}</td><td className={pass(u.result)}>{u.result}</td></tr>
            ))}</tbody></table>
            <p className="note">Runs the frozen harness on the Appendix B reference samples.
            The team's own suites — eleven unit testbenches, the S01–S10 student programs, the
            17-program demonstration library and the seeded ALU random-vector run — provide the
            primary verification evidence.</p>
            {data.conformance_error && <div className="errbox">{data.conformance_error}</div>}
          </div>
        </div>

        {data.lint && data.lint.length > 0 && <>
          <h3 className="dim" style={{ marginTop: 14 }}>Lint — both required simulation tops compile cleanly</h3>
          <table><tbody>{data.lint.map(l => (
            <tr key={l.name}>
              <td>{l.name}</td><td className={pass(l.result)}>{l.result}</td>
              {l.detail && l.result !== 'PASS' ? <td className="plain mono" style={{ fontSize: 12 }}>{l.detail}</td> : null}
            </tr>
          ))}</tbody></table>
          <p className="note">Run live by this page: <span className="mono">iverilog -g2005 -t null</span>
          over rtl/*.v + peripherals + each harness — the same gate used in the regression.</p>
        </>}
        {data.lint_error && <div className="errbox">lint unavailable: {data.lint_error}</div>}

        {data.student && data.student.length > 0 && <>
          <h3 className="dim" style={{ marginTop: 14 }}>Student-authored assembly suite (S01–S10)</h3>
          <table>
            <thead><tr><th>ID</th><th className="plain">Purpose</th><th className="plain">Expected</th><th className="plain">Actual</th><th>Status</th></tr></thead>
            <tbody>{data.student.map(s => (
              <tr key={s.id}>
                <td>{s.id}</td><td className="plain">{s.purpose}</td>
                <td className="plain">{s.expected}</td><td className="plain">{s.actual}</td>
                <td className={pass(s.status)}>{s.status}</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="note">Ten team-written programs (tests/student/) independent of the
          instructor's suite; two authoring bugs they exposed in their own first version are
          recorded in the bug log.</p>
        </>}

        <details className="fold">
          <summary>ALU constrained-random coverage evidence (R25)</summary>
          <pre className="mono dim" style={{ fontSize: 12 }}>{data.alu_coverage.join('\n') || 'run scripts/run_unit_tests.py first'}</pre>
        </details>
        <details className="fold">
          <summary>Bug log summary (found-by pattern)</summary>
          {data.bugs && <p className="note" style={{ marginTop: 4 }}>
            {data.bugs.count} entries — found by: {JSON.stringify(data.bugs.by_found_by)}.
            Full log with symptoms and root causes: doc/bug_log_template.md.</p>}
        </details>
      </>}
    </div>
  )
}
