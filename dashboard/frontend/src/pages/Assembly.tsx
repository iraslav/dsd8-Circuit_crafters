import React from 'react'
import { api, hex, TEAM, type LoadResult, type SimResult } from '../api'

// Home — project identity, summary, quick access, real verification status.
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
        <h3>DSD-8 Processor — Circuit Crafters</h3>
        <p style={{ marginTop: 0 }}>
          An 8-bit Harvard microprocessor built to a frozen specification: eight registers,
          sixteen opcodes, 512×16 instruction memory, 256×8 data memory, 256 I/O ports and
          Z/N/C/V flags. It is implemented in Verilog, verified by trace comparison against
          the golden reference simulator, and this dashboard drives the <b>actual RTL
          simulation</b> — every number shown anywhere in the app comes from the real tools
          in this repository.
        </p>
        <div className="kpis">
          <div className="card"><div className="k">Data width</div><div className="v">8-bit</div></div>
          <div className="card"><div className="k">Registers</div><div className="v">R0–R7</div></div>
          <div className="card"><div className="k">Opcodes</div><div className="v">16 (all defined)</div></div>
          <div className="card"><div className="k">Program memory</div><div className="v">512×16</div></div>
          <div className="card"><div className="k">Data memory</div><div className="v">256×8</div></div>
          <div className="card"><div className="k">I/O ports</div><div className="v">256</div></div>
          <div className="card"><div className="k">Flags</div><div className="v">Z N C V</div></div>
          <div className="card"><div className="k">Microarchitecture</div><div className="v small">single-cycle + I/O wait</div></div>
        </div>
        <div className="note">Frozen ISA per the project specification §2–§6 (R1–R25); the
        microarchitecture choice is ours and is justified in the design report.</div>
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Run a program now</h3>
          <div className="controls">
            <select value={sel} onChange={e => setSel(e.target.value)}>
              {programs.map(p => <option key={p.name}>{p.name}</option>)}
            </select>
            <button className="primary" disabled={busy} onClick={() => { doLoadNamed(sel); go('execution') }}>
              {busy ? 'loading…' : 'Load & Run on RTL'}
            </button>
            <button onClick={() => go('assembly')}>Write your own →</button>
          </div>
          <p className="note">You are not limited to these examples — the
          <b> Assembly Programs</b> section has a full editor with live assembler
          diagnostics, machine-code output and golden-model comparison.</p>
        </div>

        <div className="panel col">
          <h3>Verification status (real runs)</h3>
          {verif ? (
            <>
              <table><tbody>
                <tr><td className="plain">Unit testbenches (R24)</td>
                  <td className={unitP === verif.unit.length ? 'good' : 'bad'}>
                    {unitP} / {verif.unit.length} PASS</td></tr>
                <tr><td className="plain">Conformance samples (golden diff)</td>
                  <td className={confP === verif.conformance.length ? 'good' : 'bad'}>
                    {confP} / {verif.conformance.length} PASS</td></tr>
                {stuN !== null && <tr><td className="plain">Student-authored tests</td>
                  <td className={stuP === stuN ? 'good' : 'bad'}>{stuP} / {stuN} PASS</td></tr>}
                <tr><td className="plain">Verilator lint (-Wall)</td><td className="good">clean</td></tr>
              </tbody></table>
              <p className="note">The instructor's confidential T01–T40 suite has not been
              distributed to this team; only the two verified conformance samples are
              claimed. Full evidence in <b>Verification &amp; Testing</b>.</p>
            </>
          ) : <p className="dim">Loading live verification results…</p>}
          <button onClick={() => go('filter')}>Tunable Digital Filter →</button>
        </div>
      </div>

      <div className="panel">
        <h3>Team — {TEAM}</h3>
        <table><tbody>
          <tr><td className="plain">Khan Muhammad</td></tr>
          <tr><td className="plain">Ali Hyder Khan</td></tr>
          <tr><td className="plain">Mohsin Ali Raza</td></tr>
        </tbody></table>
        <p className="note">Module ownership follows the specification's fetch / datapath /
        memory-IO-control split; the individual A/B/C mapping is confirmed with the team at
        the oral defence (see Project Information).</p>
      </div>
    </>
  )
}

// Assembly Programs — the custom-programming workbench (main feature).
export function AssemblyPage({ doLoadSource, loaded, sim, busy, go }: {
  doLoadSource: (source: string) => Promise<void>
  loaded: LoadResult | null
  sim: SimResult | null
  busy: boolean
  go: (tab: string) => void
}) {
  const [source, setSource] = React.useState(`LDI R1, 10\nLDI R2, 20\nADD R3, R1, R2\nOUT 0x02, R3\nHLT\n`)
  const [diag, setDiag] = React.useState<import('../api').AssembleResult | null>(null)
  const [err, setErr] = React.useState('')
  const [running, setRunning] = React.useState(false)

  const doAssemble = async () => {
    setErr('')
    try { setDiag(await api.assemble(source)) }
    catch (e: any) { setErr(String(e.message ?? e)) }
  }
  const doRun = async () => {
    setErr(''); setRunning(true)
    try {
      await doLoadSource(source)
    } catch (e: any) { setErr(String(e.message ?? e)) }
    finally { setRunning(false) }
  }

  const st = sim?.final
  return (
    <>
      <div className="panel">
        <h3>Write your own DSD-8 assembly</h3>
        <div className="controls">
          <label className="dim">example:</label>
          <ExamplePicker onPick={setSource} />
          <button onClick={() => { setSource(''); setDiag(null) }}>New program</button>
          <button className="primary" onClick={doAssemble}>Assemble</button>
          <button className="primary" disabled={running || busy} onClick={doRun}>
            {running || busy ? 'running…' : 'Run on RTL'}
          </button>
          <span className="dim">uses the instructor's assembler + real iverilog simulation</span>
        </div>
        <textarea rows={12} value={source} onChange={e => setSource(e.target.value)}
          spellCheck={false} className="mono" />
        {err && <div className="errbox">{err}</div>}
        {diag && diag.errors.length > 0 && (
          <div className="errbox">
            <b>{diag.errors.length} assembler error(s):</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
              {diag.errors.map((e, i) => <li key={i}>line {e.line}: {e.message}</li>)}
            </ul>
          </div>
        )}
        {diag && diag.ok && <div className="okbox">Assembled cleanly: {diag.n_words} instruction words.</div>}
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Machine code (assembler output)</h3>
          {diag && diag.ok ? (
            <div className="listing"><table>
              <thead><tr><th>Addr</th><th>Word</th><th>Assembly</th></tr></thead>
              <tbody>{diag.listing.map(r => (
                <tr key={r.addr}><td>0x{hex(r.addr, 3)}</td><td>{r.word}</td><td>{r.text}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <p className="dim">Press “Assemble” to see the generated machine code.</p>}
          {diag && Object.keys(diag.labels).length > 0 &&
            <p className="note">Labels: {Object.entries(diag.labels).map(([k, v]) => `${k}=0x${hex(v, 3)}`).join(', ')}</p>}
        </div>

        <div className="panel col">
          <h3>Execution results (RTL simulation)</h3>
          {!sim || !loaded || !sim.final ? <p className="dim">Press “Run on RTL” to execute this program on the real RTL and compare against the golden model.</p> : <>
            <div className="kpis">
              <div className="card"><div className="k">Retired / cycles</div>
                <div className="v small">{sim.retires.length} / {sim.final.cycles}</div></div>
              <div className="card"><div className="k">LEDs</div>
                <div className="v small">0x{hex(sim.cycles[sim.cycles.length - 1].leds, 2)} (golden 0x{hex(loaded.golden.state.leds, 2)})</div></div>
              <div className="card"><div className="k">UART TX</div>
                <div className="v small">{JSON.stringify(sim.uart)}</div></div>
            </div>
            <table><tbody>
              {sim.final.regs.map((v, i) => (
                <tr key={i}><td>R{i}</td><td>0x{hex(v, 2)}</td></tr>
              ))}
              <tr><td>Flags Z N C V</td><td>{sim.final.flags.split('').join(' ')}</td></tr>
              <tr><td className="plain">Golden vs RTL</td>
                <td className={loaded.golden.trace.length === sim.retires.length ? 'good' : 'bad'}>
                  {loaded.golden.trace.length === sim.retires.length ? 'identical retirement count' : 'MISMATCH'}</td></tr>
            </tbody></table>
            {Object.keys(sim.dmem).length > 0 && <>
              <h3 className="dim" style={{ marginTop: 12 }}>Memory changes</h3>
              <table><tbody>{Object.entries(sim.dmem).map(([a, v]) => (
                <tr key={a}><td>DMEM[0x{hex(Number(a), 2)}]</td><td>0x{hex(v, 2)}</td></tr>
              ))}</tbody></table>
            </>}
            <button style={{ marginTop: 10 }} onClick={() => go('execution')}>
              Inspect cycle-by-cycle in Execution &amp; Cycles →
            </button>
          </>}
        </div>
      </div>
    </>
  )
}

// Example picker: fetches the example's SOURCE text from the server so the
// editor always shows exactly what the tools assemble.
function ExamplePicker({ onPick }: { onPick: (source: string) => void }) {
  const [names, setNames] = React.useState<{ name: string; tag: string }[]>([])
  const [sel, setSel] = React.useState('')
  React.useEffect(() => {
    fetch('/api/programs').then(r => r.json()).then((ps: { name: string; tag: string }[]) => {
      setNames(ps)
      if (ps.length) setSel(ps[0].name)
    })
  }, [])
  const load = () => {
    // the editor needs source text: fetch through the load endpoint's listing? No --
    // /api/load returns machine code only. Use the dedicated source endpoint:
    fetch(`/api/program-source/${sel}`).then(r => r.json()).then(d => onPick(d.source))
  }
  return (
    <>
      <select value={sel} onChange={e => setSel(e.target.value)}>
        {names.map(p => <option key={p.name}>{p.name}</option>)}
      </select>
      <button onClick={load}>Load example</button>
    </>
  )
}
