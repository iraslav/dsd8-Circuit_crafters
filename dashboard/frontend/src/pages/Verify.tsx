import React, { useEffect, useState } from 'react'
import { api, type VerifResult } from '../api'

// Verification — live runs of the repository's own scripts, plus the
// student-authored suite. Detailed evidence (ALU coverage, bug log) is
// collapsed until opened.
export function VerifyPage() {
  const [data, setData] = useState<VerifResult | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => { setBusy(true); try { setData(await api.verify()) } finally { setBusy(false) } }
  useEffect(() => { run() }, [])
  const pass = (s: string) => s === 'PASS' ? 'good' : 'bad'
  const unitP = data ? data.unit.filter(u => u.result === 'PASS').length : 0
  const confP = data ? data.conformance.filter(u => u.result === 'PASS').length : 0
  const stuP = data?.student ? data.student.filter(s => s.status === 'PASS').length : 0
  const stuN = data?.student?.length ?? 0

  return (
    <div className="panel">
      <h3>Verification &amp; testing</h3>
      {busy && <p className="dim">running the repository's test scripts…</p>}
      {data && <>
        <div className="kpis">
          <div className="card"><div className="k">Unit testbenches</div>
            <div className="v small"><span className={unitP === data.unit.length ? 'good' : 'bad'}>{unitP} / {data.unit.length}</span></div></div>
          <div className="card"><div className="k">Conformance (golden diff)</div>
            <div className="v small"><span className={confP === data.conformance.length ? 'good' : 'bad'}>{confP} / {data.conformance.length}</span></div></div>
          {stuN > 0 && <div className="card"><div className="k">Student-authored tests</div>
            <div className="v small"><span className={stuP === stuN ? 'good' : 'bad'}>{stuP} / {stuN}</span></div></div>}
          <div className="card"><div className="k">Bug log entries</div>
            <div className="v small">{data.bugs?.count ?? '—'}</div></div>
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
            <p className="note">Only the two verified Appendix B samples are available. The
            instructor's confidential T01–T40 suite has not been distributed and is
            <b> not claimed</b>; the runner accepts it unmodified when distributed.</p>
            {data.conformance_error && <div className="errbox">{data.conformance_error}</div>}
          </div>
        </div>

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
