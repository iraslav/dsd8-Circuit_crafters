import React from 'react'
import { decode, hex, type LoadResult, type SimResult } from '../api'
import { Waveform } from '../charts'
import { CycleToolbar, type NavMode } from '../CycleToolbar'

type Props = {
  sim: SimResult; loaded: LoadResult; idx: number; setIdx: (i: number) => void
  playing: boolean; setPlaying: (b: boolean) => void
  speed: number; setSpeed: (n: number) => void
  mode: NavMode; setMode: (m: NavMode) => void
  flagsNow: string; regsAfter: number[]
}

// Execution — the full run: navigation toolbar, waveform, architectural
// state, memory and golden-model cross-check. All data belongs to the same
// simulation run as the Architecture page (shared idx in App).
export function ExecutionPage({ sim, loaded, idx, setIdx, playing, setPlaying, speed, setSpeed, mode, setMode, flagsNow, regsAfter }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const retireCycs = sim.retires.map(r => r.cyc)

  const win = sim.cycles.slice(Math.max(0, idx - 47), idx + 1)
  const lanes = [
    { name: 'pc[11:8]', color: '#0b7285', values: win.map(x => x.pc >> 8), hex: true },
    { name: 'pc[7:0]', color: '#0b7285', values: win.map(x => x.pc & 0xFF), hex: true },
    { name: 'retire', color: '#12855f', values: win.map(x => (x.retire ? 1 : 0)) as number[] },
    { name: 'stall', color: '#b54708', values: win.map(x => (x.stall ? 1 : 0)) as number[] },
    { name: 'io_rd', color: '#7048e8', values: win.map(x => (x.io_rd ? 1 : 0)) as number[] },
    { name: 'io_wr', color: '#c2255c', values: win.map(x => (x.io_wr ? 1 : 0)) as number[] },
    { name: 'halted', color: '#d92d20', values: win.map(x => (x.halted ? 1 : 0)) as number[] },
  ]
  const state = c.halted ? 'HALTED' : c.stall ? 'WAIT (io_ready=0)' : 'RUN'

  return (
    <>
      <div className="panel">
        <h3>Execution</h3>
        <CycleToolbar idx={idx} total={sim.cycles.length} setIdx={setIdx}
          playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed}
          mode={mode} setMode={setMode}
          fsm={c.fsm} instr={d.text} pc={c.pc} retireCycs={retireCycs} />
        <div className="kpis">
          <div className="card"><div className="k">Current instruction</div>
            <div className="v small">{d.text}</div></div>
          <div className="card"><div className="k">Program counter</div>
            <div className="v small">0x{hex(c.pc, 3)}</div></div>
          <div className="card"><div className="k">Clock cycle</div>
            <div className="v small">{c.cyc} / {sim.cycles.length}</div></div>
          <div className="card"><div className="k">Instructions retired</div>
            <div className="v small">{sim.retires.filter(r => r.cyc <= c.cyc).length}</div></div>
          <div className="card"><div className="k">CPU state</div>
            <div className="v small" style={{ color: c.halted ? 'var(--bad)' : c.stall ? 'var(--warn)' : 'var(--good)' }}>{state}</div></div>
        </div>

        <Waveform lanes={lanes} startLabel={`cycles ${win[0]?.cyc}–${c.cyc}`} />
        <p className="note">Digital waveform of the last {win.length} cycles from the actual
        simulation: pc bus, retire pulses, I/O-wait stalls and bus activity. Historical cycles
        remain fully inspectable after HLT.</p>

        <details className="fold">
          <summary>Control signals &amp; I/O bus (this cycle)</summary>
          <table><tbody>
            <tr><td className="plain">control_unit</td>
              <td>pc_en={+c.pc_en} pc_load={+c.pc_load} rf_we={+c.rf_we} mem_we={+c.mem_we} flags_we={+c.flags_we} wb_sel={c.wb_sel}</td></tr>
            <tr><td className="plain">io_bus</td>
              <td>port=0x{hex(c.port, 2)} io_rd={+c.io_rd} io_wr={+c.io_wr} io_ready={+c.ready} wdata=0x{hex(c.wdata, 2)} rdata=0x{hex(c.rdata, 2)}</td></tr>
            <tr><td className="plain">board</td>
              <td>leds=0x{hex(c.leds, 2)} seg_value=0x{hex(c.seg_value, 2)} seg_enable=0x{hex(c.seg_enable, 2)}</td></tr>
            <tr><td className="plain">retirement</td>
              <td>retire={+c.retire}{c.retire ? ` — instruction ${sim.retires.findIndex(r => r.cyc === c.cyc) + 1} commits this cycle` : ''}</td></tr>
          </tbody></table>
        </details>

        <details className="fold">
          <summary>ALU, register file &amp; flags (this cycle)</summary>
          <table><tbody>
            <tr><td className="plain">alu (captured)</td>
              <td>{isAlu ? `a=0x${hex(c.alu_a, 2)} b=0x${hex(c.alu_b, 2)} → result=0x${hex(c.alu_res, 2)} Z=${+c.alu_z} N=${+c.alu_n} C=${+c.alu_c} V=${+c.alu_v}` : 'idle (non-ALU instruction)'}</td></tr>
            <tr><td className="plain">register file</td>
              <td>[{regsAfter.map(r => hex(r, 2)).join(' ')}] (architectural, after this cycle)</td></tr>
            <tr><td className="plain">flags_reg</td><td>Z N C V = {flagsNow} · flags_we={+c.flags_we}</td></tr>
          </tbody></table>
        </details>

        <details className="fold">
          <summary>Data memory &amp; UART</summary>
          {Object.keys(sim.dmem).length === 0 && sim.uart.length === 0
            ? <p className="dim">No memory writes or UART activity up to this cycle.</p> : <>
              {Object.keys(sim.dmem).length > 0 && (
                <table><tbody>{Object.entries(sim.dmem).map(([a, v]) => (
                  <tr key={a}><td>DMEM[0x{hex(Number(a), 2)}]</td><td>0x{hex(v, 2)}</td></tr>
                ))}</tbody></table>
              )}
              {sim.uart.length > 0 && <p className="mono">UART TX: {JSON.stringify(sim.uart)}</p>}
            </>}
        </details>

        <details className="fold">
          <summary>Program listing (PC highlighted) &amp; golden cross-check</summary>
          <div className="listing"><table>
            <thead><tr><th>Addr</th><th>Word</th><th>Assembly</th></tr></thead>
            <tbody>{loaded.listing.map(row => (
              <tr key={row.addr} className={row.addr === c.pc ? 'pcrow' : ''}>
                <td>0x{hex(row.addr, 3)}</td><td>{row.word}</td><td>{row.text}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <p className="note">Golden reference simulator: {loaded.golden.state.instructions_retired} retired —
          {loaded.golden.trace.length === sim.retires.length ? ' identical to the RTL so far.' : ' MISMATCH.'}</p>
        </details>
      </div>
    </>
  )
}
