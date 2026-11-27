import React, { useEffect, useMemo, useState } from 'react'
import { api, type LoadResult, type SimResult } from './api'
import {
  ArchitectureTab, CycleTab, FilterTab, InspectorTab, OverviewTab,
  PerfTab, ProgramTab, VerifyTab,
} from './tabs'

const TABS = [
  ['overview', 'Overview'], ['arch', 'Architecture'], ['program', 'Program & Memory'],
  ['cycle', 'Cycle Explorer'], ['inspect', 'Module Inspector'], ['perf', 'Performance'],
  ['verify', 'Verification'], ['filter', 'Digital Filter Studio'],
] as const

export default function App() {
  const [programs, setPrograms] = useState<{ name: string; tag: string }[]>([])
  const [selName, setSelName] = useState('demo3_bubble_sort')
  const [source, setSource] = useState('')
  const [loaded, setLoaded] = useState<LoadResult | null>(null)
  const [sim, setSim] = useState<SimResult | null>(null)
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(250)
  const [tab, setTab] = useState<string>('overview')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => { api.programs().then(ps => { setPrograms(ps); setSelName(ps[0]?.name ?? '') }) }, [])

  useEffect(() => {
    if (!playing || !sim) return
    if (idx >= sim.cycles.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setIdx(i => Math.min(i + 1, sim.cycles.length - 1)), speed)
    return () => clearTimeout(t)
  }, [playing, idx, speed, sim])

  const doLoad = async () => {
    setBusy(true); setErr(''); setPlaying(false)
    try {
      const l = await api.load(selName || undefined, selName ? undefined : source)
      const s = await api.sim(0)
      setLoaded(l); setSim(s); setIdx(0)
    } catch (e: any) { setErr(String(e.message ?? e)) }
    finally { setBusy(false) }
  }

  // architectural flags + registers replayed up to the current cycle
  const { flagsNow, regsAfter } = useMemo(() => {
    if (!sim) return { flagsNow: '0000', regsAfter: [0, 0, 0, 0, 0, 0, 0, 0] }
    const cyc = sim.cycles[idx].cyc
    let flags = '0000', regs = [0, 0, 0, 0, 0, 0, 0, 0]
    for (const r of sim.retires) {
      if (r.cyc > cyc) break
      flags = r.flags
      if (r.rf_we) regs = r.regs_after
    }
    return { flagsNow: flags, regsAfter: regs }
  }, [sim, idx])

  const doLoadProgram = (name: string) => {   // populate the editor from a built-in
    const p = programs.find(x => x.name === name)
    if (!p) return
    setSelName(name)
    fetch(`/api/load`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
      .then(() => undefined)
  }

  return (
    <>
      <h1>DSD-8 <span className="thin">Studio</span></h1>
      <div className="sub">
        live dashboard for the DSD-8 processor — every value comes from real iverilog simulation of
        rtl/, checked against the instructor's golden simulator · built-in programs: {programs.map(p => p.name).join(', ') || '…'}
      </div>
      <div className="panel">
        <div className="controls">
          <label className="dim">program:</label>
          <select value={selName} onChange={e => setSelName(e.target.value)}>
            {programs.map(p => <option key={p.name}>{p.name}</option>)}
          </select>
          <button className="primary" onClick={doLoad} disabled={busy}>
            {busy ? 'loading…' : 'Load & simulate (RTL)'}
          </button>
          {loaded && <span className="good">{sim?.retires.length ?? 0} instructions retired in {sim?.final?.cycles ?? 0} cycles</span>}
        </div>
        {err && <p className="err">{err}</p>}
      </div>

      <div className="tabs">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}
            disabled={['overview', 'arch', 'program', 'cycle', 'inspect', 'perf'].includes(id) && !sim}>
            {label}
          </button>
        ))}
      </div>

      {sim && loaded && ['overview', 'arch', 'program', 'cycle', 'inspect', 'perf'].includes(tab) && (() => {
        const props = { sim, loaded, idx, flagsNow, regsAfter }
        switch (tab) {
          case 'overview': return <OverviewTab {...props} />
          case 'arch': return <ArchitectureTab {...props} />
          case 'program': return <ProgramTab {...props} />
          case 'cycle': return <CycleTab {...props} setIdx={setIdx} playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} />
          case 'inspect': return <InspectorTab {...props} />
          case 'perf': return <PerfTab sim={sim} />
        }
      })()}
      {tab === 'verify' && <VerifyTab />}
      {tab === 'filter' && <FilterTab />}

      <div className="footer">
        Backend: FastAPI + tools/dsd8asm.py + tools/dsd8sim.py + iverilog (sim/tb_dashboard.v instrumentation) ·
        Frontend: React + TypeScript · The Tunable Digital Filter is a software DSP feature inside this app,
        logically separate from the graded processor.
      </div>
    </>
  )
}
