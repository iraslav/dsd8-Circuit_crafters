import React from 'react'

// Shared cycle-navigation toolbar. Each page (Architecture, Execution,
// Components) embeds one with its OWN navigation state — the pages share the
// same simulation trace but select cycles independently.
export type NavMode = 'cycle' | 'instr'

export type CycleNav = {
  idx: number; setIdx: (i: number) => void
  playing: boolean; setPlaying: (b: boolean) => void
  speed: number; setSpeed: (n: number) => void
  mode: NavMode; setMode: (m: NavMode) => void
}

export function CycleToolbar({ idx, total, setIdx, playing, setPlaying, speed, setSpeed, mode, setMode, fsm, instr, pc, retireCycs }: {
  idx: number
  total: number
  setIdx: (i: number) => void
  playing: boolean
  setPlaying: (b: boolean) => void
  speed: number
  setSpeed: (n: number) => void
  mode: NavMode
  setMode: (m: NavMode) => void
  fsm: string
  instr: string
  pc: number
  retireCycs: number[]
}) {
  const first = () => { setPlaying(false); setIdx(0) }
  const last = () => { setPlaying(false); setIdx(total - 1) }
  const prev = () => {
    setPlaying(false)
    const cur = idx + 1                       // 1-based cycle number
    if (mode === 'instr') {
      const prevRet = [...retireCycs].reverse().find(rc => rc < cur)
      setIdx(prevRet !== undefined ? prevRet - 1 : 0)
    } else setIdx(Math.max(0, idx - 1))
  }
  const next = () => {
    setPlaying(false)
    const cur = idx + 1
    if (mode === 'instr') {
      const nextRet = retireCycs.find(rc => rc > cur)
      setIdx(nextRet !== undefined ? nextRet - 1 : total - 1)
    } else setIdx(Math.min(total - 1, idx + 1))
  }
  const fsmPill = fsm === 'halt' ? { cls: 'pill bad', txt: 'HALT' }
    : fsm === 'wait' ? { cls: 'pill warn', txt: 'WAIT (io_ready=0)' }
    : { cls: 'pill ok', txt: 'RUN' }

  return (
    <div>
      <div className="controls">
        <button title="First cycle" onClick={first} disabled={idx === 0}>⏮</button>
        <button title={mode === 'cycle' ? 'Previous cycle' : 'Previous retired instruction'}
          onClick={prev} disabled={idx === 0}>⏪</button>
        <button className="primary" title={playing ? 'Pause playback' : 'Run playback'}
          onClick={() => setPlaying(!playing)}>
          {playing ? '⏸ Pause' : '▶ Run'}
        </button>
        <button title={mode === 'cycle' ? 'Next cycle' : 'Next retired instruction'}
          onClick={next} disabled={idx >= total - 1}>⏩</button>
        <button title="Last recorded cycle" onClick={last} disabled={idx >= total - 1}>⏭</button>
        <span className="mono" style={{ fontSize: 13, marginLeft: 4 }}>
          Cycle {idx + 1} of {total}
        </span>
        <span style={{ flex: 1 }} />
        <span className="dim" style={{ fontSize: 12 }}>playback</span>
        <select value={speed} onChange={e => setSpeed(Number(e.target.value))} style={{ width: 70 }}>
          <option value={500}>0.5×</option>
          <option value={250}>1×</option>
          <option value={125}>2×</option>
          <option value={60}>4×</option>
        </select>
        <span className="dim" style={{ fontSize: 12 }}>step</span>
        <select value={mode} onChange={e => setMode(e.target.value as NavMode)} style={{ width: 110 }}>
          <option value="cycle">Cycle mode</option>
          <option value="instr">Instruction mode</option>
        </select>
      </div>
      <input type="range" min={0} max={Math.max(0, total - 1)} value={idx}
        onChange={e => { setPlaying(false); setIdx(Number(e.target.value)) }}
        style={{ width: '100%', accentColor: '#0b7285', marginBottom: 8 }} />
      <div className="controls" style={{ marginBottom: 4 }}>
        <span className={fsmPill.cls}>{fsmPill.txt}</span>
        <span className="mono" style={{ fontSize: 12.5 }}>
          PC 0x{pc.toString(16).toUpperCase().padStart(3, '0')} · {instr}
        </span>
      </div>
    </div>
  )
}
