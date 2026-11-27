import React, { useEffect, useMemo, useState } from 'react'
import { api, TEAM, type LoadResult, type SimResult, type VerifResult } from './api'
import { HomePage } from './pages/Home'
import { AssemblyPage } from './pages/Assembly'
import { ExecutionPage } from './pages/Execution'
import { ArchitecturePage, ComponentsPage, PerformancePage } from './pages/Core'
import { VerifyPage } from './pages/Verify'
import { FilterPage } from './pages/Filter'
import { ProjectInfoPage } from './pages/ProjectInfo'

const NAV = [
  ['home', 'Home'],
  ['arch', 'Processor Architecture'],
  ['assembly', 'Assembly Programs'],
  ['execution', 'Execution & Cycles'],
  ['components', 'Components'],
  ['perf', 'Performance'],
  ['verify', 'Verification & Testing'],
  ['filter', 'Tunable Digital Filter'],
  ['info', 'Project Information'],
] as const

export default function App() {
  const [programs, setPrograms] = useState<{ name: string; tag: string }[]>([])
  const [loaded, setLoaded] = useState<LoadResult | null>(null)
  const [sim, setSim] = useState<SimResult | null>(null)
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(250)
  const [tab, setTab] = useState<string>('home')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [verif, setVerif] = useState<VerifResult | null>(null)

  useEffect(() => {
    api.programs().then(setPrograms)
    api.verify().then(setVerif).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!playing || !sim) return
    if (idx >= sim.cycles.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setIdx(i => Math.min(i + 1, sim.cycles.length - 1)), speed)
    return () => clearTimeout(t)
  }, [playing, idx, speed, sim])

  // load a built-in program by name
  const doLoadNamed = async (name: string) => {
    setBusy(true); setErr(''); setPlaying(false)
    try {
      const l = await api.load(name)
      const s = await api.sim(0)
      setLoaded(l); setSim(s); setIdx(0)
    } catch (e: any) { setErr(String(e.message ?? e)) }
    finally { setBusy(false) }
  }

  // load arbitrary source text (the assembly editor)
  const doLoadSource = async (source: string) => {
    setBusy(true); setErr(''); setPlaying(false)
    try {
      const l = await api.load(undefined, source)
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

  const needsSim = tab === 'arch' || tab === 'execution' || tab === 'components' || tab === 'perf'

  return (
    <>
      <div className="masthead">
        <h1>DSD-8 Processor <span className="team">— {TEAM}</span></h1>
        <div className="sub">
          8-bit Harvard microprocessor in Verilog · verified against the golden reference
          simulator · this dashboard runs the actual RTL under Icarus Verilog ·
          Digital System Design, weeks 11–16
        </div>
      </div>

      <nav className="tabs">
        {NAV.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''}
            onClick={() => setTab(id)} disabled={needsSim && !sim}>
            {label}
          </button>
        ))}
      </nav>

      {err && <div className="errbox">{err}</div>}

      {tab === 'home' && (
        <HomePage programs={programs} doLoadNamed={doLoadNamed} busy={busy} verif={verif} go={setTab} />
      )}
      {tab === 'arch' && sim && (
        <ArchitecturePage sim={sim} idx={idx} flagsNow={flagsNow} regsAfter={regsAfter} />
      )}
      {tab === 'assembly' && (
        <AssemblyPage doLoadSource={doLoadSource} loaded={loaded} sim={sim} busy={busy} go={setTab} />
      )}
      {tab === 'execution' && sim && loaded && (
        <ExecutionPage sim={sim} loaded={loaded} idx={idx} setIdx={setIdx}
          playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} />
      )}
      {tab === 'components' && sim && (
        <ComponentsPage sim={sim} idx={idx} flagsNow={flagsNow} regsAfter={regsAfter} />
      )}
      {tab === 'perf' && sim && <PerformancePage sim={sim} />}
      {tab === 'verify' && <VerifyPage />}
      {tab === 'filter' && <FilterPage />}
      {tab === 'info' && <ProjectInfoPage />}

      <div className="footer">
        Data provenance: tools/dsd8asm.py (instructor assembler) · tools/dsd8sim.py (golden
        reference) · iverilog simulation of rtl/ via sim/tb_dashboard.v instrumentation ·
        scipy for the software filter. “Circuit Crafters” is the team name; the graded
        deliverables are the Verilog processor and its verification evidence.
      </div>
    </>
  )
}
