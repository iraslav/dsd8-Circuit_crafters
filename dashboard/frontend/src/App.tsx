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
  ['home', 'Overview'],
  ['assembly', 'Assembly'],
  ['arch', 'Architecture'],
  ['execution', 'Execution'],
  ['components', 'Components'],
  ['perf', 'Performance'],
  ['verify', 'Verification'],
  ['filter', 'Digital Filter'],
  ['info', 'About Project'],
] as const

// friendly fallback when a section that needs simulation data is opened
// before the first (auto-started) run has finished
function EmptyState({ go }: { go: (tab: string) => void }) {
  return (
    <div className="panel">
      <h3>Simulation starting…</h3>
      <p className="dim" style={{ margin: '0 0 12px' }}>
        This section shows data from a real RTL simulation. The first demonstration
        program is loading — if it hasn't started (for example because the backend was
        offline), start it here:
      </p>
      <div className="controls">
        <button className="primary" onClick={() => go('home')}>Go to Overview → Start Demonstration</button>
      </div>
      <p className="note">Nothing on this page is ever fabricated: the numbers appear once
      the actual iverilog run completes.</p>
    </div>
  )
}

export default function App() {
  const [programs, setPrograms] = useState<{ name: string; tag: string }[]>([])
  const [loaded, setLoaded] = useState<LoadResult | null>(null)
  const [sim, setSim] = useState<SimResult | null>(null)
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(250)
  const [mode, setMode] = useState<'cycle' | 'instr'>('cycle')
  const [tab, setTab] = useState<string>('home')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [verif, setVerif] = useState<VerifResult | null>(null)
  const [backend, setBackend] = useState<'checking' | 'up' | 'down'>('checking')

  const checkHealth = () => {
    setBackend('checking')
    api.health().then(() => setBackend('up')).catch(() => setBackend('down'))
  }
  useEffect(() => {
    checkHealth()
    api.programs().then(setPrograms)
    api.verify().then(setVerif).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!playing || !sim) return
    if (idx >= sim.cycles.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setIdx(i => Math.min(i + 1, sim.cycles.length - 1)), speed)
    return () => clearTimeout(t)
  }, [playing, idx, speed, sim])

  // NOTE: no background auto-run. Background loads raced with user actions
  // (a busy-guarded click would be silently dropped and its result
  // overwritten). The user starts every simulation from the Demonstration
  // Center; sections without data show a friendly starting panel instead.

  const doLoadNamed = async (name: string) => {
    if (busy) return                      // no duplicate simultaneous runs
    setBusy(true); setErr(''); setPlaying(false)
    try {
      const l = await api.load(name)
      const s = await api.sim(0)
      setLoaded(l); setSim(s); setIdx(0)   // stale UI state reset with the new run
    } catch (e: any) {
      setErr(String(e.message ?? e))       // last successful result stays on screen
    } finally { setBusy(false) }
  }

  const doLoadSource = async (source: string) => {
    if (busy) return
    setBusy(true); setErr(''); setPlaying(false)
    try {
      const l = await api.load(undefined, source)
      const s = await api.sim(0)
      setLoaded(l); setSim(s); setIdx(0)
    } catch (e: any) {
      setErr(String(e.message ?? e))
    } finally { setBusy(false) }
  }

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
  void needsSim

  return (
    <>
      <header className="masthead">
        <h1>DSD-8 Processor</h1>
        <span className="team">Circuit Crafters</span>
        <span className="desc">An 8-bit processor designed and implemented using Verilog HDL,
        with an integrated tunable digital filter.</span>
      </header>

      <nav className="tabs">
        {NAV.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''}
            onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {backend === 'down' && (
        <div className="errbox">
          <b>Dashboard backend is not reachable.</b> Start it with
          <span className="mono"> cd dashboard/backend &amp;&amp; python -m uvicorn main:app --port 8010</span>
          , then <button onClick={checkHealth}>Retry</button>.
        </div>
      )}
      {backend === 'checking' && <div className="okbox">Connecting to the simulation backend…</div>}
      {err && <div className="errbox">{err}</div>}
      {busy && <div className="okbox">Running the RTL simulation… (real iverilog run)</div>}

      {tab === 'home' && (
        <HomePage doLoadSource={doLoadSource} busy={busy || backend !== 'up'}
          verif={verif} sim={sim} loaded={loaded} go={setTab} />
      )}
      {tab === 'arch' && (sim
        ? <ArchitecturePage sim={sim} idx={idx} setIdx={setIdx}
            playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed}
            mode={mode} setMode={setMode} flagsNow={flagsNow} regsAfter={regsAfter} />
        : <EmptyState go={setTab} />)}
      {tab === 'assembly' && (
        <AssemblyPage doLoadSource={doLoadSource} loaded={loaded} sim={sim} busy={busy} go={setTab} />
      )}
      {tab === 'execution' && (sim && loaded
        ? <ExecutionPage sim={sim} loaded={loaded} idx={idx} setIdx={setIdx}
            playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed}
            mode={mode} setMode={setMode} flagsNow={flagsNow} regsAfter={regsAfter} />
        : <EmptyState go={setTab} />)}
      {tab === 'components' && (sim
        ? <ComponentsPage sim={sim} idx={idx} flagsNow={flagsNow} regsAfter={regsAfter} />
        : <EmptyState go={setTab} />)}
      {tab === 'perf' && (sim
        ? <PerformancePage sim={sim} />
        : <EmptyState go={setTab} />)}
      {tab === 'verify' && <VerifyPage />}
      {tab === 'filter' && <FilterPage />}
      {tab === 'info' && <ProjectInfoPage />}

      <div className="footer">
        All processor values on this site come from real iverilog simulation of rtl/, checked
        against the golden reference simulator. The digital filter is a software feature
        (scipy) integrated into the same application.
      </div>
    </>
  )
}
