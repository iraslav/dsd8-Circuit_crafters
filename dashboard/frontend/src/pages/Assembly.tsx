import React, { useEffect, useRef, useState } from 'react'
import { api, hex, type AssembleResult, type LibraryCatalog, type LibraryEntry, type LoadResult, type SimResult } from '../api'
import { highlightLine } from '../highlight'

// Assembly — the custom-programming workbench: editor with line numbers and
// syntax highlighting, assembler diagnostics with line numbers, example
// programs from the same verified library as the Demonstration Center (with
// purpose / expected result / concepts shown next to the editor), machine
// code and execution results in a tabbed secondary area.
export function AssemblyPage({ doLoadSource, loaded, sim, busy, go }: {
  doLoadSource: (source: string) => Promise<void>
  loaded: LoadResult | null
  sim: SimResult | null
  busy: boolean
  go: (tab: string) => void
}) {
  const [source, setSource] = useState(`LDI R1, 10\nLDI R2, 20\nADD R3, R1, R2\nOUT 0x02, R3\nHLT\n`)
  const [diag, setDiag] = useState<AssembleResult | null>(null)
  const [diagSource, setDiagSource] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [running, setRunning] = useState(false)
  const [pane, setPane] = useState<'machine' | 'errors' | 'results'>('machine')
  const [lib, setLib] = useState<LibraryCatalog | null>(null)
  const [entry, setEntry] = useState<LibraryEntry | null>(null)
  const [example, setExample] = useState('')
  const taRef = useRef<HTMLTextAreaElement>(null)
  const preRef = useRef<HTMLPreElement>(null)
  const gutRef = useRef<HTMLDivElement>(null)

  // Run is only possible after THIS exact source assembled cleanly
  const runReady = !!diag && diag.ok && diagSource === source

  const stem = (f: string) => f.replace(/\.asm$/, '')
  const findEntry = (name: string): LibraryEntry | null =>
    lib ? [...lib.beginner, ...lib.advanced].find(en => stem(en.file) === name) ?? null : null

  useEffect(() => {
    api.library().then(cat => {
      setLib(cat)
      const first = cat.beginner[0]
      if (first) { setEntry(first); setExample(stem(first.file)); loadExample(stem(first.file), first) }
    }).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const syncScroll = () => {
    const ta = taRef.current
    if (preRef.current && ta) { preRef.current.scrollTop = ta.scrollTop; preRef.current.scrollLeft = ta.scrollLeft }
    if (gutRef.current && ta) gutRef.current.style.transform = `translateY(${-ta.scrollTop}px)`
  }

  const doAssemble = async () => {
    setErr('')
    try {
      const d = await api.assemble(source)
      setDiag(d)
      setDiagSource(source)
      setPane(d.ok ? 'machine' : 'errors')
    } catch (e: any) { setErr(String(e.message ?? e)) }
  }
  const doRun = async () => {
    if (!runReady) return                    // enforce Assemble → Run → Results
    setErr(''); setRunning(true)
    try {
      await doLoadSource(source)
      setDiag(await api.assemble(source))
      setDiagSource(source)
      setPane('results')
    } catch (e: any) { setErr(String(e.message ?? e)) }
    finally { setRunning(false) }
  }
  const doReset = async () => {
    setDiag(null); setDiagSource(null); setErr('')
    if (example) loadExample(example)
    else setSource('')
  }
  const doClear = () => {
    setSource(''); setDiag(null); setDiagSource(null); setErr(''); setPane('machine')
  }
  const loadExample = async (name: string, en?: LibraryEntry) => {
    setErr(''); setDiag(null); setDiagSource(null)
    try {
      const d = await fetch(`/api/program-source/${name}`).then(r => r.json())
      setSource(d.source)
      setExample(name)
      setEntry(en ?? findEntry(name))
      const diag = await api.assemble(d.source)     // known-good examples assemble reliably
      setDiag(diag); setDiagSource(d.source)
      setPane(diag.ok ? 'machine' : 'errors')
    }
    catch (e: any) { setErr(String(e.message ?? e)) }
  }

  const lineCount = Math.max(1, source.split('\n').length)
  // instructions demonstrated: read from the assembled listing (what the
  // machine actually executes), never from the prose
  const concepts = diag && diag.ok
    ? [...new Set(diag.listing.map(r => r.text.split(/[\s,]+/)[0]).filter(t => /^[A-Z]/.test(t)))]
    : []
  const usesInput = /\bIN\b/.test(source)
  const tabBtn = (id: typeof pane, label: string) => (
    <button key={id} onClick={() => setPane(id)}
      style={{
        background: pane === id ? 'var(--panel)' : 'transparent', border: pane === id ? '1px solid var(--line)' : '1px solid transparent',
        borderRadius: 6, color: pane === id ? 'var(--text)' : 'var(--dim)',
        fontWeight: pane === id ? 600 : 500, boxShadow: pane === id ? '0 1px 2px rgba(16,24,40,.05)' : 'none',
      }}>
      {label}{id === 'errors' && diag && diag.errors.length > 0 ? ` (${diag.errors.length})` : ''}
    </button>
  )

  return (
    <>
      <div className="panel">
        <h3>Assembly editor</h3>
        <div className="controls">
          <label className="dim">example program</label>
          <select value={example} onChange={e => loadExample(e.target.value)} style={{ maxWidth: 260 }}>
            <option value="">— none —</option>
            {lib && <optgroup label="Beginner">{lib.beginner.map(en =>
              <option key={en.id} value={stem(en.file)}>{en.id} · {en.title}</option>)}</optgroup>}
            {lib && <optgroup label="Advanced">{lib.advanced.map(en =>
              <option key={en.id} value={stem(en.file)}>{en.id} · {en.title}</option>)}</optgroup>}
          </select>
          <button onClick={doReset} title="Reload the selected example">Reset</button>
          <button onClick={doClear} title="Empty the editor">Clear</button>
          <span style={{ flex: 1 }} />
          <button onClick={doAssemble}>Assemble</button>
          <button className="primary" disabled={running || busy || !runReady}
            title={runReady ? 'Run this program on the real RTL' : 'Assemble successfully first'}
            onClick={doRun}>
            {running || busy ? 'running…' : 'Run'}
          </button>
          {!runReady && <span className="dim" style={{ fontSize: 12 }}>Run enables after a successful Assemble</span>}
        </div>

        <div className="editor">
          <div className="gutter" aria-hidden>
            <div ref={gutRef} className="gutter-inner">
              {Array.from({ length: lineCount }, (_, i) => <div key={i}>{i + 1}</div>)}
            </div>
          </div>
          <div className="edwrap">
            <pre ref={preRef} aria-hidden>
              {source.split('\n').map((l, i) => <div key={i} style={{ minHeight: 20 }}>{highlightLine(l) }{'\n'}</div>)}
            </pre>
            <textarea ref={taRef} value={source} spellCheck={false} wrap="off"
              onChange={e => setSource(e.target.value)} onScroll={syncScroll}
              onKeyDown={e => { if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget; const s = t.selectionStart; setSource(source.slice(0, s) + '    ' + source.slice(t.selectionEnd)); requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 4 }) } }} />
          </div>
        </div>
        {err && <div className="errbox">{err}</div>}
        <p className="note" style={{ marginTop: 8 }}>Write your own program or load an example —
        then <b>Assemble</b> (instructor's assembler, full diagnostics) and <b>Run</b> (real
        iverilog simulation of the RTL, cross-checked against the golden reference model).</p>
      </div>

      {entry && diagSource === source && (
        <div className="panel">
          <div className="controls">
            <h3 style={{ margin: 0 }}>{entry.id} — {entry.title}</h3>
            <span style={{ flex: 1 }} />
            <span className="pill ok">{entry.difficulty}</span>
            <span className="pill">{entry.category}</span>
          </div>
          <p className="dim" style={{ fontSize: 13, margin: '6px 0 8px' }}>{entry.explanation}</p>
          <table><tbody>
            <tr><td className="plain" style={{ width: 170 }}>Expected result</td>
              <td>{entry.expected || (entry.expected_leds ? `LEDs = ${entry.expected_leds}` : '')}</td></tr>
            <tr><td className="plain">Instructions demonstrated</td>
              <td>{concepts.length ? concepts.join(' · ') : 'assemble to see the instruction mix'}</td></tr>
            {usesInput && <tr><td className="plain">Required inputs</td>
              <td>this program reads an IN port — the reference peripherals supply the value (switches on port 0x00 / SLOW_ECHO on 0x40, as coded)</td></tr>}
          </tbody></table>
        </div>
      )}

      <div className="panel">
        <div className="controls" style={{ marginBottom: 12 }}>
          <div style={{ display: 'inline-flex', gap: 2, background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 8, padding: 3 }}>
            {tabBtn('machine', 'Machine code')}
            {tabBtn('errors', 'Errors')}
            {tabBtn('results', 'Execution result')}
          </div>
          <span style={{ flex: 1 }} />
          {sim && <button onClick={() => go('execution')}>Open in Execution →</button>}
        </div>

        {pane === 'machine' && (diag && diag.ok ? (
          <>
            <div className="okbox">Assembled cleanly: {diag.n_words} instruction words → loaded into
            the 512 × 16 instruction memory for the RTL run.</div>
            <div className="listing"><table>
              <thead><tr><th>Addr</th><th>Word</th><th>Assembly</th></tr></thead>
              <tbody>{diag.listing.map(r => (
                <tr key={r.addr}><td>0x{hex(r.addr, 3)}</td><td>{r.word}</td><td>{r.text}</td></tr>
              ))}</tbody>
            </table></div>
            {Object.keys(diag.labels).length > 0 &&
              <p className="note">Labels: {Object.entries(diag.labels).map(([k, v]) => `${k}=0x${hex(v, 3)}`).join(', ')}</p>}
          </>
        ) : diag ? (
          <div className="errbox">
            <b>{diag.errors.length} assembler error(s) — fix these lines and assemble again:</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
              {diag.errors.map((e, i) => <li key={i}><b>line {e.line}</b>: {e.message}</li>)}
            </ul>
          </div>
        ) : <p className="dim">Press “Assemble” to generate machine code with the instructor's assembler.</p>)}

        {pane === 'errors' && (diag && diag.errors.length > 0 ? (
          <div className="errbox">
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {diag.errors.map((e, i) => <li key={i}><b>line {e.line}</b>: {e.message}</li>)}
            </ul>
          </div>
        ) : diag && diag.ok ? <div className="okbox">No errors — the program assembles cleanly.</div>
          : <p className="dim">No diagnostics yet — assemble a program first.</p>)}

        {pane === 'results' && (sim && loaded && sim.final ? (
          <>
            <div className="kpis">
              <div className="card"><div className="k">Retired / cycles</div>
                <div className="v small">{sim.retires.length} / {sim.final.cycles}</div></div>
              <div className="card"><div className="k">LEDs</div>
                <div className="v small">0x{hex(sim.cycles[sim.cycles.length - 1].leds, 2)}</div></div>
              <div className="card"><div className="k">UART TX</div>
                <div className="v small">{JSON.stringify(sim.uart)}</div></div>
              <div className="card"><div className="k">Golden model</div>
                <div className="v small" style={{ color: loaded.golden.trace.length === sim.retires.length ? 'var(--good)' : 'var(--bad)' }}>
                  {loaded.golden.trace.length === sim.retires.length ? 'matches RTL' : 'MISMATCH'}</div></div>
            </div>
            <table style={{ marginTop: 10 }}><tbody>
              {sim.final.regs.map((v, i) => (
                <React.Fragment key={i}>
                  {i % 4 === 0 && <tr />}
                  <td style={{ border: 'none' }}><span className="dim">R{i}</span>&nbsp; 0x{hex(v, 2)}</td>
                </React.Fragment>
              ))}
              <td style={{ border: 'none' }}><span className="dim">ZNCV</span>&nbsp; {sim.final.flags}</td>
            </tbody></table>
            {Object.keys(sim.dmem).length > 0 && <>
              <h3 className="dim" style={{ marginTop: 12 }}>Memory changes</h3>
              <table><tbody>{Object.entries(sim.dmem).map(([a, v]) => (
                <tr key={a}><td>DMEM[0x{hex(Number(a), 2)}]</td><td>0x{hex(v, 2)}</td></tr>
              ))}</tbody></table>
            </>}
            <p className="note">Executed on the actual RTL (iverilog). Full cycle-by-cycle view
            in <b>Execution</b>; the block diagram live during the run is in <b>Architecture</b>.</p>
          </>
        ) : <p className="dim">Press “Run” to execute this program on the real RTL and compare
          it with the golden reference simulator.</p>)}
      </div>
    </>
  )
}
