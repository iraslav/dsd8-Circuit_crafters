import React from 'react'
import { api, decode, hex, type LoadResult, type SimResult } from '../api'
import { Waveform } from '../charts'

type Props = {
  sim: SimResult; loaded: LoadResult; idx: number; setIdx: (i: number) => void
  playing: boolean; setPlaying: (b: boolean) => void; speed: number; setSpeed: (n: number) => void
}

// Execution & Cycles — instruction-granularity and cycle-granularity views of
// the actual RTL simulation, plus the architectural results of the run.
export function ExecutionPage({ sim, loaded, idx, setIdx, playing, setPlaying, speed, setSpeed }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const clickBtn = (label: string) => {
    const b = [...document.querySelectorAll("button")].find(x => x.textContent?.trim() === label)
    if (b && !b.disabled) b.click()
  }
  // architectural state replayed up to the current cycle
  const cyc = c.cyc
  let flags = '0000', regs = [0, 0, 0, 0, 0, 0, 0, 0]
  for (const r of sim.retires) {
    if (r.cyc > cyc) break
    flags = r.flags
    if (r.rf_we) regs = r.regs_after
  }
  const win = sim.cycles.slice(Math.max(0, idx - 47), idx + 1)
  const lanes = [
    { name: 'pc[11:8]', color: '#0b7285', values: win.map(x => x.pc >> 8), hex: true },
    { name: 'pc[7:0]', color: '#0b7285', values: win.map(x => x.pc & 0xFF), hex: true },
    { name: 'retire', color: '#2f9e44', values: win.map(x => (x.retire ? 1 : 0)) as number[] },
    { name: 'stall', color: '#e8590c', values: win.map(x => (x.stall ? 1 : 0)) as number[] },
    { name: 'io_rd', color: '#7048e8', values: win.map(x => (x.io_rd ? 1 : 0)) as number[] },
    { name: 'io_wr', color: '#d6336c', values: win.map(x => (x.io_wr ? 1 : 0)) as number[] },
    { name: 'halted', color: '#e03131', values: win.map(x => (x.halted ? 1 : 0)) as number[] },
  ]
  return (
    <>
      <div className="panel">
        <h3>Cycle explorer — cycle {c.cyc} of {sim.cycles.length}</h3>
        <div className="controls">
          <button onClick={() => { setPlaying(false); setIdx(0) }}>⏮ Reset</button>
          <button onClick={() => { setPlaying(false); setIdx(Math.max(0, idx - 1)) }}>‹ Step cycle</button>
          <button className="primary" onClick={() => {
            setPlaying(false)
            const nx = sim.cycles.findIndex(x => x.cyc > c.cyc && x.retire)
            setIdx(nx >= 0 ? nx : idx)
          }}>« Step instruction</button>
          <button onClick={() => setIdx(Math.min(sim.cycles.length - 1, idx + 1))}>Step cycle ›</button>
          <button className="primary" onClick={() => setPlaying(!playing)}>{playing ? '⏸ Pause' : '▶ Run'}</button>
          <select value={speed} onChange={e => setSpeed(Number(e.target.value))}>
            <option value={600}>slow (600 ms/cycle)</option>
            <option value={250}>normal (250 ms/cycle)</option>
            <option value={60}>fast (60 ms/cycle)</option>
          </select>
          <span className="dim mono">state: {c.halted ? 'HALTED' : c.stall ? 'stalled (io_ready=0)' : 'running'}</span>
        </div>
        <Waveform lanes={lanes} startLabel={`cycles ${win[0]?.cyc}–${c.cyc}`} />
        <div className="kpis" style={{ marginTop: 10 }}>
          <div className="card"><div className="k">Fetch (PC / IR)</div>
            <div className="v small mono">0x{hex(c.pc, 3)} · {hex(c.ir, 4)} <span className="dim">({d.text})</span></div></div>
          <div className="card"><div className="k">Control signals</div>
            <div className="v small mono">pc_en={+c.pc_en} pc_load={+c.pc_load} rf_we={+c.rf_we} mem_we={+c.mem_we} flags_we={+c.flags_we} wb_sel={c.wb_sel}</div></div>
          <div className="card"><div className="k">I/O bus</div>
            <div className="v small mono">port=0x{hex(c.port, 2)} wr={+c.io_wr} rd={+c.io_rd} ready={+c.ready} wdata=0x{hex(c.wdata, 2)} rdata=0x{hex(c.rdata, 2)}</div></div>
          <div className="card"><div className="k">Retirement</div>
            <div className="v small mono">retire={+c.retire}{c.retire ? ` (instruction ${sim.retires.findIndex(r => r.cyc === c.cyc) + 1})` : ''}</div></div>
          <div className="card"><div className="k">Board</div>
            <div className="v small mono">leds=0x{hex(c.leds, 2)} seg=0x{hex(c.seg_value, 2)}/{hex(c.seg_enable, 2)}</div></div>
        </div>
        <div className="note">Every value above is sampled from the actual iverilog simulation
        (sim/tb_dashboard.v instrumentation of rtl/) — nothing is reconstructed.</div>
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Program listing with live PC</h3>
          <div className="listing"><table>
            <thead><tr><th>Addr</th><th>Word</th><th>Assembly</th></tr></thead>
            <tbody>{loaded.listing.map(row => (
              <tr key={row.addr} className={row.addr === c.pc ? 'pcrow' : ''}>
                <td>0x{hex(row.addr, 3)}</td><td>{row.word}</td><td>{row.text}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="note">Highlighted row = program counter at cycle {c.cyc}.</div>
        </div>

        <div className="panel col">
          <h3>Architectural state after cycle {c.cyc}</h3>
          <div className="kpis" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {regs.map((v, i) => (
              <div key={i} className="card"><div className="k">R{i}</div><div className="v">0x{hex(v, 2)}</div></div>
            ))}
          </div>
          <p className="mono">Flags Z N C V = <span className="accent">{flags}</span> · halted = {String(!!c.halted)}</p>
          {sim.uart.length > 0 && <p className="mono">UART TX: {JSON.stringify(sim.uart)} (bytes observed on port 0x20)</p>}
          <h3 className="dim" style={{ marginTop: 12 }}>Data memory (nonzero)</h3>
          <table><tbody>
            {Object.keys(sim.dmem).length === 0 && <tr><td className="dim plain">all zeros so far</td></tr>}
            {Object.entries(sim.dmem).map(([a, v]) => (
              <tr key={a}><td>DMEM[0x{hex(Number(a), 2)}]</td><td>0x{hex(v, 2)}</td></tr>
            ))}
          </tbody></table>
          <h3 className="dim" style={{ marginTop: 12 }}>Golden model cross-check</h3>
          <table><tbody>
            <tr><td className="plain">Instructions retired</td>
              <td>{sim.retires.length} (golden {loaded.golden.state.instructions_retired})</td></tr>
            <tr><td className="plain">Trace vs golden</td>
              <td className={loaded.golden.trace.length === sim.retires.length ? 'good' : 'bad'}>
                {loaded.golden.trace.length === sim.retires.length ? 'identical length — run the conformance script for the byte diff' : 'MISMATCH'}</td></tr>
          </tbody></table>
        </div>
      </div>
    </>
  )
}
