import React, { useEffect, useState } from 'react'
import { api, type VerifResult } from '../api'

// Verification & Testing — live runs of the repository's own scripts, plus the
// student-authored assembly suite.
export function VerifyPage() {
  const [data, setData] = useState<VerifResult | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => { setBusy(true); try { setData(await api.verify()) } finally { setBusy(false) } }
  useEffect(() => { run() }, [])
  const pass = (s: string) => s === 'PASS' ? 'good' : 'bad'
  return (
    <div className="panel">
      <h3>Verification &amp; testing — live runs of this repository's own scripts</h3>
      {busy && <p className="dim">running unit tests + conformance + collecting student results…</p>}
      {data && <>
        <div className="row">
          <div className="col">
            <h3 className="dim">Unit testbenches — scripts/run_unit_tests.py (R24)</h3>
            <table><tbody>{data.unit.map(u => (
              <tr key={u.name}><td>{u.name}</td><td className={pass(u.result)}>{u.result}</td></tr>
            ))}</tbody></table>
            {data.unit_error && <div className="errbox">{data.unit_error}</div>}
          </div>
          <div className="col">
            <h3 className="dim">Conformance — scripts/run_conformance.py (frozen harness vs golden)</h3>
            <table><tbody>{data.conformance.map(u => (
              <tr key={u.name}><td>{u.name}</td><td className={pass(u.result)}>{u.result}</td></tr>
            ))}</tbody></table>
            <p className="note">Only the two verified Appendix B samples are available. The
            instructor's confidential T01–T40 suite has <b>not</b> been distributed and is
            <b> not claimed</b>; the runner accepts it unmodified when distributed.</p>
            {data.conformance_error && <div className="errbox">{data.conformance_error}</div>}
          </div>
        </div>
        {data.student && <>
          <h3 className="dim">Student-authored assembly regression suite — scripts/run_student_tests.py</h3>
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
          <p className="note">These ten programs were written by the team (see tests/student/)
          and are independent of the instructor's suite. Two authoring bugs they exposed in
          their own first version are recorded honestly in the bug log (#17, #18).</p>
        </>}
        <h3 className="dim">ALU constrained-random coverage evidence (R25)</h3>
        <pre className="mono dim" style={{ fontSize: 12 }}>{data.alu_coverage.join('\n') || 'run scripts/run_unit_tests.py first'}</pre>
        {data.bugs && <p className="dim">Bug log: {data.bugs.count} entries — found by: {JSON.stringify(data.bugs.by_found_by)}</p>}
      </>}
    </div>
  )
}
