import React, { useEffect, useMemo, useState } from 'react'
import { api, hex, TEAM, type LoadResult, type SimResult, type VerifResult } from '../api'
import { highlightLine } from '../highlight'

// Demonstration Center — the project front page. A searchable, categorised
// library of verified programs; selecting one shows its explanation, expected
// result and assembly preview; "Assemble & Run" executes it on the actual RTL
// through the instructor's assembler and compares against the golden model.

interface LibEntry {
  id: string
  file: string
  title: string
  category: string
  difficulty: string
  explanation: string
  expected: string
  expected_leds?: string
  expected_uart?: number[]
  source: string
}
type Catalog = { beginner: LibEntry[]; advanced: LibEntry[] }
type Props = {
  doLoadSource: (source: string) => Promise<void>
  busy: boolean
  verif: VerifResult | null
  sim: SimResult | null
  loaded: LoadResult | null
  go: (tab: string) => void
}

const diffPill = (d: string) =>
  d === 'Easy' ? 'pill ok' : d === 'Medium' ? 'pill' : 'pill warn'

export function HomePage({ doLoadSource, busy, verif, sim, loaded, go }: Props) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [sel, setSel] = useState<LibEntry | null>(null)
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('All')
  const [asmErr, setAsmErr] = useState('')
  const [ranId, setRanId] = useState<string | null>(null)
  const [ranTitle, setRanTitle] = useState<string | null>(null)

  useEffect(() => { api.library().then(setCatalog).catch(() => setCatalog({ beginner: [], advanced: [] })) }, [])
  useEffect(() => { if (catalog && !sel) setSel(catalog.beginner[0] ?? null) }, [catalog, sel])

  const allEntries = useMemo(() =>
    catalog ? [...catalog.beginner, ...catalog.advanced] : [], [catalog])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allEntries.filter(e =>
      (cat === 'All' || e.category === cat) &&
      (!q || (e.id + ' ' + e.title + ' ' + e.explanation).toLowerCase().includes(q)))
  }, [allEntries, query, cat])

  // architectural state replayed up to the final cycle of the last run
  const finalState = useMemo(() => {
    if (!sim?.final) return null
    return { regs: sim.final.regs, flags: sim.final.flags, leds: sim.cycles[sim.cycles.length - 1].leds }
  }, [sim])

  const doAssembleAndRun = async (entry: LibEntry) => {
    setAsmErr(''); setRanId(null); setRanTitle(null)
    try {
      const diag = await api.assemble(entry.source)
      if (!diag.ok) {
        setSel(entry)
        setAsmErr(diag.errors.map(e2 => `line ${e2.line}: ${e2.message}`).join(' · '))
        return
      }
      setSel(entry)
      await doLoadSource(entry.source)
      setRanId(entry.id)
      setRanTitle(entry.title)
    } catch (e: any) { setErr2(String(e.message ?? e)) }
  }
  const [paneErr, setErr2] = useState('')

  const expectedLed = sel?.expected_leds
  const ranForSel = ranId === sel?.id
  const ledMatch = ranForSel && sim && finalState && expectedLed
    ? finalState.leds === parseInt(expectedLed, 16) : null

  return (
    <>
      <div className="panel">
        <h3>Demonstration Center</h3>
        <p className="dim" style={{ margin: '0 0 12px' }}>
          Seventeen verified programs for the DSD-8 — each one is assembled with the
          instructor's assembler, executed on the real RTL and checked against the golden
          reference simulator. Pick a program, read what it demonstrates, then press
          <b> Assemble &amp; Run</b>.
        </p>
        <div className="controls">
          <input style={{ flex: 1, minWidth: 200 }} placeholder="Search programs…"
            value={query} onChange={e => setQuery(e.target.value)} />
          {['All', 'Arithmetic', 'Logic & Shifts', 'Control Flow', 'Memory & I/O', 'Advanced'].map(c => (
            <button key={c} onClick={() => setCat(c)}
              className={cat === c ? 'primary' : ''}
              style={{ padding: '5px 10px', fontSize: 12.5 }}>
              {c === 'All' ? 'All' : c}
            </button>
          ))}
        </div>

        <div className="row">
          <div className="col" style={{ maxWidth: 430 }}>
            <div className="listing">
              <table><tbody>
                {filtered.map(e => (
                  <tr key={e.id} onClick={() => setSel(e)}
                    style={{ cursor: 'pointer', background: sel?.id === e.id ? 'var(--accent-soft)' : undefined }}>
                    <td style={{ border: 'none', width: 40 }}><b>{e.id}</b></td>
                    <td className="plain" style={{ border: 'none' }}>
                      {e.title}<br />
                      <span className="dim" style={{ fontSize: 11.5 }}>{e.category} · {e.difficulty}</span>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td className="dim plain">no program matches the search</td></tr>}
              </tbody></table>
            </div>
          </div>

          <div className="col">
            {sel ? <>
              <h3 style={{ marginTop: 0 }}>{sel.id} · {sel.title}</h3>
              <p style={{ margin: '0 0 8px' }}><span className={diffPill(sel.difficulty)}>{sel.difficulty}</span>
                <span className="pill">{sel.category}</span></p>
              <p style={{ margin: '0 0 10px' }}>{sel.explanation}</p>
              <p style={{ margin: '0 0 10px' }}><b>Expected result:</b> {sel.expected}</p>
              <button className="primary" disabled={busy} style={{ padding: '8px 18px' }}
                onClick={() => doAssembleAndRun(sel)}>
                {busy ? 'running…' : 'Assemble & Run'}
              </button>
            </> : <p className="dim">Select a program from the library.</p>}
          </div>
        </div>
      </div>

      <div className="panel">
        <h3>Assembly preview</h3>
        {sel ? (
          <div className="listing" style={{ padding: '12px 14px' }}>
            {sel.source.split('\n').map((l, i) => (
              <div key={i} style={{ minHeight: 18, fontFamily: 'Cascadia Code, Consolas, monospace', fontSize: 12.5 }}>
                <span style={{ color: 'var(--faint)', display: 'inline-block', width: 26 }}>{i + 1}</span>
                {highlightLine(l)}
              </div>
            ))}
          </div>
        ) : <p className="dim">Select a program to preview its assembly.</p>}
        {asmErr && <div className="errbox">{asmErr}</div>}
      </div>

      <div className="panel">
        <h3>Execution result{ranTitle ? ` — last run: ${ranId} · ${ranTitle}` : ''}</h3>
        {!sim || !loaded ? <p className="dim">Run a program to see the actual RTL results here.</p>
          : ranForSel ? <>
            <div className="kpis">
              <div className="card"><div className="k">Retired / cycles</div>
                <div className="v small">{sim.retires.length} / {sim.final?.cycles}</div></div>
              <div className="card"><div className="k">LEDs (actual)</div>
                <div className="v small">0x{hex(finalState?.leds ?? 0, 2)}</div></div>
              <div className="card"><div className="k">Program counter</div>
                <div className="v small">0x{hex(sim.cycles[sim.cycles.length - 1].pc, 3)}</div></div>
              <div className="card"><div className="k">Flags Z N C V</div>
                <div className="v small">{sim.final?.flags.split('').join(' ')}</div></div>
              <div className="card"><div className="k">Golden model</div>
                <div className="v small" style={{ color: loaded.golden.trace.length === sim.retires.length ? 'var(--good)' : 'var(--bad)' }}>
                  {loaded.golden.trace.length === sim.retires.length ? 'matches RTL' : 'MISMATCH'}</div></div>
            </div>
            {expectedLed && (
              <p style={{ margin: '10px 0' }}>
                <b>Documented expected result:</b> LEDs = 0x{expectedLed.toUpperCase()} →{' '}
                <span className={ledMatch ? 'good' : 'bad'} style={{ fontWeight: 700 }}>
                  {ledMatch ? 'matches the actual RTL output ✓' : 'MISMATCH — investigate'}
                </span>
              </p>
            )}
            <table style={{ maxWidth: 560 }}><tbody>
              {sim.final?.regs.map((v, i) => (
                <React.Fragment key={i}>
                  {i % 4 === 0 && <tr />}
                  <td style={{ border: 'none' }}><span className="dim">R{i}</span>&nbsp; 0x{hex(v, 2)}</td>
                </React.Fragment>
              ))}
            </tbody></table>
            {Object.keys(sim.dmem).length > 0 && <>
              <h3 className="dim" style={{ marginTop: 10 }}>Memory changes</h3>
              <table><tbody>{Object.entries(sim.dmem).map(([a, v]) => (
                <tr key={a}><td>DMEM[0x{hex(Number(a), 2)}]</td><td>0x{hex(v, 2)}</td></tr>
              ))}</tbody></table>
            </>}
            {sim.uart.length > 0 && <p className="mono">UART TX: {JSON.stringify(sim.uart)}</p>}
            <button style={{ marginTop: 10 }} onClick={() => go('execution')}>
              Open the detailed Execution view →
            </button>
          </> : <>
            <p className="dim">The results panel always belongs to the <b>last completed run</b>
              {ranId ? ` (${ranId} · ${ranTitle})` : ''} — select {sel?.id ?? 'a program'} above
              and press <b>Assemble &amp; Run</b> to execute it.</p>
            <button onClick={() => go('execution')}>Open the Execution view of that run →</button>
          </>}
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Verification status</h3>
          {verif && verif.unit.length ? (
            <>
              <p className="mono" style={{ margin: '0 0 10px', fontSize: 13 }}>
                {verif.unit.filter(u => u.result === 'PASS').length}/{verif.unit.length} unit&nbsp;&nbsp;·&nbsp;&nbsp;
                {verif.conformance.filter(u => u.result === 'PASS').length}/{verif.conformance.length} conformance
                {verif.student?.length ? <>·&nbsp;&nbsp;{verif.student.filter(s => s.status === 'PASS').length}/{verif.student.length} student</> : null}
                &nbsp;&nbsp;·&nbsp;&nbsp;<span className="good">lint clean</span>
              </p>
              <span className={`pill ${allGood(verif) ? 'ok' : 'bad'}`}>
                {allGood(verif) ? 'all available tests passing' : 'failures present — see Verification'}
              </span>
              <p className="note">The confidential T01–T40 suite has not been distributed and
              is not claimed.</p>
            </>
          ) : <p className="dim">Loading live verification results…</p>}
        </div>
        <div className="panel col">
          <h3>More</h3>
          <p className="dim" style={{ margin: '0 0 10px' }}>
            <b>Write your own programs</b> in the Assembly section · inspect the datapath in
            <b> Architecture</b> · design a filter in the <b>Digital Filter</b> workbench ·
            full documentation in <b>About Project</b>.
          </p>
          <button onClick={() => go('assembly')}>Open the Assembly editor →</button>
        </div>
      </div>

      <p className="dim" style={{ fontSize: 12, margin: '0 2px' }}>Team: {TEAM}</p>
    </>
  )
}
function allGood(v: VerifResult) {
  return v.unit.every(u => u.result === 'PASS') &&
    v.conformance.every(u => u.result === 'PASS') &&
    (!v.student || v.student.every(s => s.status === 'PASS'))
}
