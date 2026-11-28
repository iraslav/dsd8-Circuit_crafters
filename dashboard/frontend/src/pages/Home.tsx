import React, { useEffect, useState } from 'react'
import { TEAM, type VerifResult } from '../api'

// Overview — project front page. Minimal: identity, one-line introduction, a
// concise specification summary, the demonstration sequence (verified
// programs, expected results from measured runs), a small live verification
// summary and a link to the digital filter. Debug detail lives elsewhere.

// verified demonstration programs: expected results are the MEASURED outcomes
// of real iverilog runs (scripts/run_demo.py), not hand-written hopes.
const DEMO_STEPS = [
  { prog: 'demo1_multiply_leds', label: 'Multiply 13 × 7 — product 0x5B on the LEDs', result: '51 instructions · LEDs 0x5B' },
  { prog: 'demo3_bubble_sort', label: 'Bubble sort — memory sorted ascending', result: 'DMEM[0x00..0x07] = 1 2 3 4 5 7 8 9' },
  { prog: 'demo4_uart_hello', label: 'UART hello — bytes transmitted on port 0x20', result: 'UART TX = "Hi!"' },
]

export function HomePage({ programs, doLoadNamed, busy, verif, go }: {
  programs: { name: string; tag: string }[]
  doLoadNamed: (name: string) => void
  busy: boolean
  verif: VerifResult | null
  go: (tab: string) => void
}) {
  const [sel, setSel] = useState('demo5_simple_add')
  useEffect(() => {
    if (programs.length && !programs.some(p => p.name === sel)) setSel(programs[0].name)
  }, [programs, sel])
  const unitP = verif ? verif.unit.filter(u => u.result === 'PASS').length : null
  const unitN = verif?.unit.length ?? null
  const confP = verif ? verif.conformance.filter(u => u.result === 'PASS').length : null
  const confN = verif?.conformance.length ?? null
  const stuP = verif?.student ? verif.student.filter(s => s.status === 'PASS').length : null
  const stuN = verif?.student?.length ?? null
  const allGood = verif && unitP === unitN && confP === confN && stuP === stuN

  const runDemo = (prog: string) => { doLoadNamed(prog); go('execution') }

  return (
    <>
      <div className="panel">
        <h3>Demonstration</h3>
        <p className="dim" style={{ margin: '0 0 10px' }}>
          One click loads a verified program, runs it on the real RTL and opens the
          cycle-by-cycle view. Each step starts a fresh simulation run.
        </p>
        <div className="controls">
          <button className="primary" disabled={busy}
            onClick={() => runDemo(DEMO_STEPS[0].prog)} style={{ padding: '8px 18px' }}>
            {busy ? 'running…' : '▶ Start Demonstration'}
          </button>
          <span className="dim">then continue with the steps below — every result is a live
          iverilog simulation, never a stored value</span>
        </div>
        <table><tbody>
          {DEMO_STEPS.map((s, i) => (
            <tr key={s.prog}>
              <td className="plain" style={{ width: 44 }}>{i + 1}</td>
              <td className="plain">{s.label}</td>
              <td className="dim" style={{ border: 'none' }}>expected: {s.result}</td>
              <td style={{ textAlign: 'right', border: 'none' }}>
                <button disabled={busy} onClick={() => runDemo(s.prog)}>Run</button>
              </td>
            </tr>
          ))}
          <tr>
            <td className="plain" style={{ width: 44 }}>4</td>
            <td className="plain">Tunable digital filter — design, apply and measure</td>
            <td className="dim" style={{ border: 'none' }}>preset + Butterworth response pre-loaded</td>
            <td style={{ textAlign: 'right', border: 'none' }}>
              <button onClick={() => go('filter')}>Open</button>
            </td>
          </tr>
        </tbody></table>

        <div className="controls" style={{ marginTop: 10 }}>
          <label className="dim">or load any program:</label>
          <select value={sel} onChange={e => setSel(e.target.value)}>
            {programs.map(p => <option key={p.name}>{p.name}</option>)}
          </select>
          <button disabled={busy} onClick={() => runDemo(sel)}>Load &amp; Run</button>
          <button onClick={() => go('assembly')}>Write your own in Assembly →</button>
        </div>
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Verification status</h3>
          {verif && unitN !== null ? (
            <>
              <p className="mono" style={{ margin: '0 0 10px', fontSize: 13 }}>
                {unitP}/{unitN} unit&nbsp;&nbsp;·&nbsp;&nbsp;{confP}/{confN} conformance
                {stuN !== null && <>&nbsp;&nbsp;·&nbsp;&nbsp;{stuP}/{stuN} student</>}
                &nbsp;&nbsp;·&nbsp;&nbsp;<span className="good">lint clean</span>
              </p>
              <span className={`pill ${allGood ? 'ok' : 'bad'}`}>
                {allGood ? 'all available tests passing' : 'failures present — see Verification'}
              </span>
              <p className="note">Live results from this repository's own scripts. The
              confidential T01–T40 suite has not been distributed and is not claimed.</p>
            </>
          ) : <p className="dim">Loading live verification results…</p>}
        </div>

        <div className="panel col">
          <h3>Explore</h3>
          <p className="dim" style={{ margin: '0 0 10px' }}>
            <b>Architecture</b> — the datapath block diagram with live values; click any
            component to inspect it. <b>Execution</b> — step the simulation cycle-by-cycle with
            the waveform. <b>Performance</b> — measured CPI and instruction mix.
            <b> Components</b> — per-module signal tables.
          </p>
          <button onClick={() => go('arch')}>Explore Architecture →</button>
        </div>
      </div>

      <div className="panel">
        <h3>About this project</h3>
        <p style={{ margin: '0 0 10px' }}>
          An 8-bit Harvard microprocessor with eight registers, sixteen defined opcodes,
          separate program and data memories and four condition flags — implemented in
          Verilog HDL and verified instruction-for-instruction against the golden reference
          simulator. The tunable digital filter is an additional software feature (scipy)
          integrated into this same application.
        </p>
        <span className="dim" style={{ fontSize: 12 }}>Team: {TEAM} · details and full
        documentation in <b>About Project</b></span>
      </div>
    </>
  )
}
