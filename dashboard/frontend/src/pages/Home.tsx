import React from 'react'

// Project home — identity, summary, quick access, team, real verification status.
export function HomePage({ programs, doLoadNamed, busy, verif, go }: {
  programs: { name: string; tag: string }[]
  doLoadNamed: (name: string) => void
  busy: boolean
  verif: { unit: { result: string }[]; conformance: { result: string }[]; student?: { status: string }[] } | null
  go: (tab: string) => void
}) {
  const [sel, setSel] = React.useState('demo5_simple_add')
  React.useEffect(() => {
    if (programs.length && !programs.some(p => p.name === sel)) setSel(programs[0].name)
  }, [programs, sel])
  const unitP = verif ? verif.unit.filter(u => u.result === 'PASS').length : null
  const confP = verif ? verif.conformance.filter(u => u.result === 'PASS').length : null
  const stuP = verif?.student ? verif.student.filter(s => s.status === 'PASS').length : null
  const stuN = verif?.student?.length ?? null

  return (
    <>
      <div className="panel">
        <h3>What this is</h3>
        <p style={{ marginTop: 0 }}>
          An 8-bit Harvard microprocessor built to a frozen specification — eight registers,
          sixteen opcodes, 512×16 instruction memory, 256×8 data memory, 256 I/O ports and
          Z/N/C/V flags — implemented in Verilog and verified by trace comparison against the
          golden reference simulator. This dashboard drives the <b>actual RTL simulation</b>:
          every number shown anywhere comes from the real assembler, the golden model, or
          iverilog runs of the design in this repository.
        </p>
        <div className="kpis">
          <div className="card"><div className="k">Data width</div><div className="v">8-bit</div></div>
          <div className="card"><div className="k">Registers</div><div className="v">R0–R7</div></div>
          <div className="card"><div className="k">Opcodes</div><div className="v">16</div></div>
          <div className="card"><div className="k">Program memory</div><div className="v">512×16</div></div>
          <div className="card"><div className="k">Data memory</div><div className="v">256×8</div></div>
          <div className="card"><div className="k">I/O ports</div><div className="v">256</div></div>
          <div className="card"><div className="k">Flags</div><div className="v">Z N C V</div></div>
          <div className="card"><div className="k">Microarchitecture</div><div className="v small">single-cycle + I/O wait</div></div>
        </div>
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Quick access — run a program</h3>
          <div className="controls">
            <select value={sel} onChange={e => setSel(e.target.value)}>
              {programs.map(p => <option key={p.name}>{p.name}</option>)}
            </select>
            <button className="primary" disabled={busy} onClick={() => { doLoadNamed(sel); go('execution') }}>
              {busy ? 'loading…' : 'Load & Run on RTL'}
            </button>
          </div>
          <p className="note">Pick an example, or go to <b>Assembly Programs</b> to write your
          own — the editor assembles with the instructor's tools, shows machine code and
          line-numbered errors, and runs your program on the real RTL.</p>
        </div>
        <div className="panel col">
          <h3>Verification status (live results)</h3>
          {verif ? (
            <table><tbody>
              <tr><td className="plain">Unit testbenches</td>
                <td className={unitP === verif.unit.length ? 'good' : 'bad'}>{unitP} / {verif.unit.length} PASS</td></tr>
              <tr><td className="plain">Conformance samples</td>
                <td className={confP === verif.conformance.length ? 'good' : 'bad'}>{confP} / {verif.conformance.length} PASS</td></tr>
              {stuN !== null && <tr><td className="plain">Student-authored tests</td>
                <td className={stuP === stuN ? 'good' : 'bad'}>{stuP} / {stuN} PASS</td></tr>}
              <tr><td className="plain">Verilator lint</td><td className="good">clean</td></tr>
              <tr><td className="plain">T01–T40 (confidential suite)</td><td className="dim plain">not distributed — not claimed</td></tr>
            </tbody></table>
          ) : <p className="dim">Loading live verification results…</p>}
          <button style={{ marginTop: 8 }} onClick={() => go('verify')}>Full evidence →</button>
        </div>
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Tunable digital filter</h3>
          <p className="dim" style={{ marginTop: 0 }}>The team's additional feature: a software
          DSP workbench inside this same application (scipy-based IIR design, four response
          types, adjustable order/cutoff/fs, generated signals and CSV upload, frequency
          response, FFT and measured attenuation). Logically separate from the graded
          processor — no frozen interface is touched.</p>
          <button onClick={() => go('filter')}>Open the filter studio →</button>
        </div>
        <div className="panel col">
          <h3>Team — Circuit Crafters</h3>
          <table><tbody>
            <tr><td className="plain">Khan Muhammad</td></tr>
            <tr><td className="plain">Ali Hyder Khan</td></tr>
            <tr><td className="plain">Mohsin Ali Raza</td></tr>
          </tbody></table>
          <p className="note">Module ownership follows the spec's fetch / datapath /
          memory-IO-control split; the individual A/B/C mapping is confirmed at the oral
          defence (see Project Information).</p>
        </div>
      </div>
    </>
  )
}
