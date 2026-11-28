import React, { useEffect, useRef, useState } from 'react'
import { api, hex, type AssembleResult, type LoadResult, type SimResult } from '../api'

const MNEMONICS = new Set(['NOP', 'LDI', 'LD', 'ST', 'ADD', 'SUB', 'AND', 'OR', 'XOR', 'SHL', 'SHR',
  'CMP', 'JMP', 'BEQ', 'BNE', 'BCS', 'BCC', 'BMI', 'BPL', 'BVS', 'BVC', 'IN', 'OUT', 'HLT', 'MOV', 'NOT'])

// one source line -> highlighted spans (React escapes text automatically)
function highlightLine(line: string): React.ReactNode {
  const ci = line.indexOf(';')
  const code = ci >= 0 ? line.slice(0, ci) : line
  const comment = ci >= 0 ? line.slice(ci) : ''
  const nodes: React.ReactNode[] = []
  const parts = code.split(/([A-Za-z_][A-Za-z0-9_]*:|,|\s+|[A-Za-z_][A-Za-z0-9_]*|0[xX][0-9A-Fa-f]+|\d+)/g)
  const labelRe = /^[A-Za-z_][A-Za-z0-9_]*:$/
  let atStart = true
  parts.forEach((p, i) => {
    if (!p) return
    if (labelRe.test(p)) { nodes.push(<span key={i} className="tok-label">{p}</span>); atStart = false; return }
    if (/^\s+$/.test(p) || p === ',') { nodes.push(<span key={i}>{p}</span>); return }
    const up = p.toUpperCase()
    if (MNEMONICS.has(up) && (atStart || nodes.length === 0 || /^\s*$/.test(String(parts[i - 1])))) {
      nodes.push(<span key={i} className="tok-op">{p}</span>); atStart = false; return
    }
    if (/^R\d$/i.test(p)) { nodes.push(<span key={i} className="tok-reg">{p}</span>); atStart = false; return }
    if (/^0[xX][0-9A-Fa-f]+$|^\d+$/.test(p)) { nodes.push(<span key={i} className="tok-num">{p}</span>); atStart = false; return }
    nodes.push(<span key={i}>{p}</span>)
    if (!/^\s*$/.test(p)) atStart = false
  })
  if (comment) nodes.push(<span key="c" className="tok-com">{comment}</span>)
  return nodes
}

// Assembly — the custom-programming workbench: editor with line numbers and
// syntax highlighting, assembler diagnostics with line numbers, machine code
// and execution results in a tabbed secondary area.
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
  const [examples, setExamples] = useState<{ name: string; tag: string }[]>([])
  const [example, setExample] = useState('')
  const taRef = useRef<HTMLTextAreaElement>(null)
  const preRef = useRef<HTMLPreElement>(null)
  const gutRef = useRef<HTMLDivElement>(null)

  // Run is only possible after THIS exact source assembled cleanly
  const runReady = !!diag && diag.ok && diagSource === source

  useEffect(() => { api.programs().then(ps => { setExamples(ps); if (ps.length) setExample(ps[0].name) }) }, [])
  // assemble the default example on arrival so the page is demo-ready immediately
  useEffect(() => { doAssemble() }, [])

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
    if (example) {
      try {
        const d = await fetch(`/api/program-source/${example}`).then(r => r.json())
        setSource(d.source)
        const diag = await api.assemble(d.source)   // known-good examples assemble reliably
        setDiag(diag); setDiagSource(d.source)
      }
      catch { setSource('') }
    } else setSource('')
  }
  const loadExample = async (name: string) => {
    setErr(''); setDiag(null); setDiagSource(null)
    try {
      const d = await fetch(`/api/program-source/${name}`).then(r => r.json())
      setSource(d.source)
      const diag = await api.assemble(d.source)     // known-good examples assemble reliably
      setDiag(diag); setDiagSource(d.source)
      setPane(diag.ok ? 'machine' : 'errors')
    }
    catch (e: any) { setErr(String(e.message ?? e)) }
  }

  const lineCount = source.split('\n').length
  const tabBtn = (id: typeof pane, label: string, show?: boolean) => (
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
          <select value={example} onChange={e => { setExample(e.target.value); loadExample(e.target.value) }}>
            {examples.map(p => <option key={p.name}>{p.name}</option>)}
          </select>
          <button onClick={doReset}>Reset</button>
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
      </div>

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
            <div className="okbox">Assembled cleanly: {diag.n_words} instruction words.</div>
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
            <b>{diag.errors.length} assembler error(s):</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
              {diag.errors.map((e, i) => <li key={i}>line {e.line}: {e.message}</li>)}
            </ul>
          </div>
        ) : <p className="dim">Press “Assemble” to generate machine code with the instructor's assembler.</p>)}

        {pane === 'errors' && (diag && diag.errors.length > 0 ? (
          <div className="errbox">
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {diag.errors.map((e, i) => <li key={i}>line {e.line}: {e.message}</li>)}
            </ul>
          </div>
        ) : diag && diag.ok ? <div className="okbox">No errors.</div>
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
            in <b>Execution</b>.</p>
          </>
        ) : <p className="dim">Press “Run” to execute this program on the real RTL and compare
          it with the golden reference simulator.</p>)}
      </div>
    </>
  )
}
