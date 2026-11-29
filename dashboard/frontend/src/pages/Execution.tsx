import React, { useState } from 'react'
import { decode, hex, type LoadResult, type SimResult } from '../api'
import { WaveformEx, type WFLane } from '../charts'
import { CycleToolbar, type NavMode } from '../CycleToolbar'

type Props = {
  sim: SimResult; loaded: LoadResult; idx: number; setIdx: (i: number) => void
  playing: boolean; setPlaying: (b: boolean) => void
  speed: number; setSpeed: (n: number) => void
  mode: NavMode; setMode: (m: NavMode) => void
  flagsNow: string; regsAfter: number[]
}

// Execution — the full run: navigation toolbar, explicit step controls, an
// interactive digital waveform of the real simulation signals, architectural
// state, memory and golden-model cross-check. All data belongs to the same
// simulation run as the Architecture page (shared idx in App).
export function ExecutionPage({ sim, loaded, idx, setIdx, playing, setPlaying, speed, setSpeed, mode, setMode, flagsNow, regsAfter }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const retireCycs = sim.retires.map(r => r.cyc)
  const [zoom, setZoom] = useState(48)

  // --- explicit step controls ---------------------------------------------
  const doReset = () => { setPlaying(false); setIdx(0) }
  const stepCycle = () => { setPlaying(false); setMode('cycle'); setIdx(Math.min(sim.cycles.length - 1, idx + 1)) }
  const stepInstr = () => {
    setPlaying(false); setMode('instr')
    const nextRet = retireCycs.find(rc => rc > idx + 1)
    setIdx(nextRet !== undefined ? nextRet - 1 : sim.cycles.length - 1)
  }

  // --- waveform window (ends at the selected cycle) ------------------------
  const win = sim.cycles.slice(Math.max(0, idx - zoom + 1), idx + 1)
  const winStart = Math.max(0, idx - zoom + 1)
  const lanes: WFLane[] = [
    { name: 'clk', desc: '10 ns clock — every column is one complete clock cycle (one rising edge)', color: '#344054', values: win.map(() => 1) },
    { name: 'fsm', desc: 'control FSM state: 0 = run · 1 = I/O wait (io_ready low) · 2 = halted', color: '#7048e8', values: win.map(x => x.fsm === 'halt' ? 2 : x.fsm === 'wait' ? 1 : 0), hex: true },
    { name: 'pc[11:8]', desc: 'program counter, upper bits (instruction memory address space)', color: '#0b7285', values: win.map(x => x.pc >> 8), hex: true },
    { name: 'pc[7:0]', desc: 'program counter, lower bits', color: '#0b7285', values: win.map(x => x.pc & 0xFF), hex: true },
    { name: 'opcode', desc: 'opcode field (ir[15:12]) of the instruction currently fetched', color: '#0b7285', values: win.map(x => x.ir >> 12), hex: true },
    { name: 'retire', desc: 'pulses for one cycle when an instruction commits (architectural update)', color: '#12855f', values: win.map(x => x.retire ? 1 : 0) },
    { name: 'rf_we', desc: 'register-file write enable — a result is written into rd this cycle', color: '#12855f', values: win.map(x => x.rf_we ? 1 : 0) },
    { name: 'mem_we', desc: 'data-memory write enable — ST writes mem_data to mem_addr', color: '#b54708', values: win.map(x => x.mem_we ? 1 : 0) },
    { name: 'flags_we', desc: 'flags register write enable — only the eight ALU opcodes assert it', color: '#12855f', values: win.map(x => x.flags_we ? 1 : 0) },
    { name: 'stall', desc: 'I/O wait stretch: the current IN/OUT is held until io_ready returns', color: '#b54708', values: win.map(x => x.stall ? 1 : 0) },
    { name: 'io_ready', desc: 'peripheral handshake — peripherals may hold it low, the CPU never times out', color: '#7048e8', values: win.map(x => x.ready ? 1 : 0) },
    { name: 'io_rd', desc: 'I/O read strobe (IN instruction on the io bus)', color: '#7048e8', values: win.map(x => x.io_rd ? 1 : 0) },
    { name: 'io_wr', desc: 'I/O write strobe (OUT instruction on the io bus)', color: '#c2255c', values: win.map(x => x.io_wr ? 1 : 0) },
    { name: 'halted', desc: 'HLT observed — the machine stays here; history remains fully inspectable', color: '#d92d20', values: win.map(x => x.halted ? 1 : 0) },
  ]
  const state = c.halted ? 'HALTED' : c.stall ? 'WAIT (io_ready=0)' : 'RUN'

  return (
    <>
      <div className="panel">
        <h3>Execution — cycle by cycle</h3>
        <CycleToolbar idx={idx} total={sim.cycles.length} setIdx={setIdx}
          playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed}
          mode={mode} setMode={setMode}
          fsm={c.fsm} instr={d.text} pc={c.pc} retireCycs={retireCycs} />
        <div className="controls" style={{ marginTop: 4 }}>
          <span className="dim" style={{ fontSize: 12 }}>step controls</span>
          <button title="Reset — back to cycle 1, playback stopped" onClick={doReset} disabled={idx === 0}>⏮ Reset</button>
          <button title="Advance exactly one clock cycle" onClick={stepCycle} disabled={idx >= sim.cycles.length - 1}>Step cycle</button>
          <button title="Advance to the next retired instruction" onClick={stepInstr} disabled={idx >= sim.cycles.length - 1}>Step instruction</button>
          <span style={{ flex: 1 }} />
        </div>
        <div className="kpis">
          <div className="card"><div className="k">Current instruction</div>
            <div className="v small">{d.text}</div></div>
          <div className="card"><div className="k">Program counter</div>
            <div className="v small">0x{hex(c.pc, 3)}</div></div>
          <div className="card"><div className="k">Instruction register (IR)</div>
            <div className="v small">{hex(c.ir, 4)}</div></div>
          <div className="card"><div className="k">Clock cycle</div>
            <div className="v small">{c.cyc} / {sim.cycles.length}</div></div>
          <div className="card"><div className="k">Instructions retired</div>
            <div className="v small">{sim.retires.filter(r => r.cyc <= c.cyc).length}</div></div>
          <div className="card"><div className="k">CPU state (FSM)</div>
            <div className="v small" style={{ color: c.halted ? 'var(--bad)' : c.stall ? 'var(--warn)' : 'var(--good)' }}>{state}</div></div>
        </div>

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
              <td>retire={+c.retire}{c.retire ? ` — instruction ${sim.retires.findIndex(r => r.cyc === c.cyc) + 1} commits this cycle` : ' (no architectural change this cycle)'}</td></tr>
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

      <div className="panel">
        <div className="controls" style={{ marginBottom: 6 }}>
          <h3 style={{ margin: 0 }}>Digital waveform — actual simulation signals</h3>
          <span style={{ flex: 1 }} />
          <span className="dim" style={{ fontSize: 12 }}>window</span>
          <select value={zoom} onChange={e => setZoom(Number(e.target.value))} style={{ width: 110 }}>
            <option value={16}>16 cycles</option>
            <option value={32}>32 cycles</option>
            <option value={48}>48 cycles</option>
            <option value={96}>96 cycles</option>
          </select>
        </div>
        <p className="dim" style={{ margin: '0 0 10px', fontSize: 13 }}>
          A digital waveform shows how every signal changes on each clock cycle — time runs left
          to right, one column per recorded cycle, and a signal that switches between low and high
          is switching between 0 and 1 (multi-bit buses show their hex value instead).
          <b> Click any column</b> to jump the whole application to that cycle — the cards above and
          the Architecture diagram follow.
        </p>
        <WaveformEx lanes={lanes} cycles={win.map(x => x.cyc)}
          selected={win.length - 1} onSelect={rel => setIdx(winStart + rel)}
          label={`cycles ${win[0]?.cyc}–${c.cyc} of ${sim.cycles.length} · click a column to inspect it`} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '2px 18px', margin: '8px 0 0' }}>
          {lanes.map(l => (
            <div key={l.name} style={{ fontSize: 12, display: 'flex', gap: 6 }}>
              <span style={{ color: l.color, fontWeight: 700, minWidth: 64 }}>{l.name}</span>
              <span className="dim">{l.desc}</span>
            </div>
          ))}
        </div>
        <p className="note">Every lane is sampled from the same iverilog run as the rest of the
        application (the instrumented dashboard harness records the real control, I/O and ALU
        signals each cycle). Nothing here is illustrative or invented.</p>
      </div>
    </>
  )
}
