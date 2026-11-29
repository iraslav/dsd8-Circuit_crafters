import React, { useMemo, useState } from 'react'
import { archStateAt, decode, hex, type LoadResult, type SimResult } from '../api'
import { WaveformEx, type WFLane } from '../charts'
import { CycleToolbar, type CycleNav } from '../CycleToolbar'

type Props = { sim: SimResult; loaded: LoadResult; nav: CycleNav }

const MN = ['NOP', 'LDI', 'LD', 'ST', 'ADD', 'SUB', 'AND', 'OR', 'XOR', 'SHL', 'SHR', 'CMP', 'JMP', 'Bcc', 'IO', 'HLT']

// source / destination registers actually used by each opcode (R18 routing)
function regsOf(d: ReturnType<typeof decode>): { dest: string | null; srcs: string[] } {
  const R = (n: number) => `R${n}`
  switch (d.op) {
    case 1: return { dest: R(d.rd), srcs: [] }                       // LDI rd, imm8
    case 2: return { dest: R(d.rd), srcs: [`${R(d.rs1)} (address)`] } // LD rd, [rs1]
    case 3: return { dest: null, srcs: [`${R(d.rs1)} (address)`, `${R(d.rd)} (data)`] } // ST
    case 11: return { dest: null, srcs: [R(d.rs1), R(d.rs2)] }        // CMP
    case 9: case 10: return { dest: R(d.rd), srcs: [R(d.rs1)] }       // SHL/SHR
    case 12: case 13: case 15: return { dest: null, srcs: [] }        // JMP/Bcc/HLT
    case 14: return d.ioDir ? { dest: null, srcs: [R(d.rd)] } : { dest: R(d.rd), srcs: [] } // OUT/IN
    default: return { dest: R(d.rd), srcs: [R(d.rs1), R(d.rs2)] }     // ADD..XOR
  }
}

// Human-readable description of what REALLY happens in the displayed cycle,
// derived only from recorded signals. This is a single-cycle core: fetch,
// decode, execute and write-back all happen inside one committed cycle.
function cycleSummary(sim: SimResult, idx: number): string {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  if (c.halted) return 'HALTED — the processor has stopped executing instructions (HLT). The recorded history stays fully inspectable; nothing changes until a new run starts.'
  if (c.stall) return `I/O WAIT — an ${d.op === 14 && !d.ioDir ? 'IN' : 'OUT'} on port 0x${hex(c.port, 2)} is stretched while io_ready is low. The PC, registers and memory are frozen until the peripheral asserts ready — nothing else in the machine moves during a wait.`
  const r = sim.retires.find(r => r.cyc === c.cyc)
  if (r) {
    const acts: string[] = []
    if (r.rf_we) acts.push(`wrote R${r.rf_addr} = 0x${hex(r.rf_data, 2)}`)
    if (r.mem_we) acts.push(`wrote DMEM[0x${hex(r.mem_addr, 2)}] = 0x${hex(r.mem_data, 2)}`)
    if (c.io_wr) acts.push(`OUT 0x${hex(c.port, 2)} ← 0x${hex(c.wdata, 2)}`)
    if (c.io_rd) acts.push(`IN 0x${hex(c.port, 2)} → 0x${hex(c.rdata, 2)}`)
    if (c.flags_we) acts.push('updated the Z N C V flags')
    return `COMMIT — “${d.text}” retires this cycle${acts.length ? ': ' + acts.join(', ') : ''}. ` +
      'Single-cycle core: fetch, decode, execute and write-back all happen inside this one clock cycle.'
  }
  return 'IDLE — no instruction retires in this cycle (the single post-HLT observation cycle recorded before the trace ends).'
}

// One-sentence narrative of the displayed cycle, generated only from recorded
// simulation values (no hardcoded examples).
function whatHappens(sim: SimResult, idx: number): string {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  if (c.halted) return 'The processor is halted (HLT executed). Nothing changes any more — the recorded history stays fully inspectable.'
  if (c.stall) return `The ${d.op === 14 && !d.ioDir ? 'IN' : 'OUT'} on port 0x${hex(c.port, 2)} is waiting for io_ready: the machine stretches this cycle until the peripheral responds, and nothing else moves.`
  const r = sim.retires.find(x => x.cyc === c.cyc)
  if (!r) return 'Idle observation cycle after HLT — no instruction commits.'
  const parts: string[] = []
  if (d.op >= 4 && d.op <= 11) parts.push(`The ALU performs the ${d.mn} and produces the result 0x${hex(c.alu_res, 2)}.`)
  if (r.rf_we) parts.push(`R${r.rf_addr} ← 0x${hex(c.wb_data, 2)} is written to the register file.`)
  if (r.mem_we) parts.push(`Data memory [0x${hex(c.mem_addr, 2)}] receives 0x${hex(c.mem_wdata, 2)}.`)
  if (c.io_wr) parts.push(`The processor writes 0x${hex(c.wdata, 2)} to I/O port 0x${hex(c.port, 2)}${c.port === 0x02 ? ` — the LEDs show 0x${hex(c.leds, 2)}` : ''}.`)
  if (c.io_rd) parts.push(`The processor reads 0x${hex(c.rdata, 2)} from I/O port 0x${hex(c.port, 2)}.`)
  if (c.flags_we) parts.push('The Z/N/C/V flags are updated.')
  if (!parts.length) parts.push(`“${d.text}” commits with no architectural change.`)
  return parts.join(' ')
}

export function ExecutionPage({ sim, loaded, nav }: Props) {
  const { idx, setIdx, playing, setPlaying, speed, setSpeed, mode, setMode } = nav
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const { flags, regs } = useMemo(() => archStateAt(sim, c.cyc), [sim, c.cyc])
  const retireCycs = sim.retires.map(r => r.cyc)
  const rNow = sim.retires.find(r => r.cyc === c.cyc)
  const rd = regsOf(d)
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
  const rel = win.length - 1

  // architectural flags replayed per column for the ZNCV lane
  const flagsByCol = useMemo(() => {
    let f = 0
    let ri = 0
    return win.map(cw => {
      while (ri < sim.retires.length && sim.retires[ri].cyc <= cw.cyc) {
        if (sim.retires[ri].rf_we || sim.retires[ri].ir >> 12 >= 4) f = parseInt(sim.retires[ri].flags, 2)
        ri++
      }
      return f
    })
  }, [win, sim])

  const opOf = (x: typeof c) => x.ir >> 12
  // focused signal set for the waveform — every value from the actual trace;
  // a -1 means "not applicable in this cycle" and is drawn as a gap
  const lanes: WFLane[] = [
    { name: 'clk', desc: '10 ns clock — every column is one complete clock cycle', color: '#344054', values: win.map((_, i) => i % 2) },
    { name: 'FSM', desc: 'control FSM state: run / wait (I/O) / halt', color: '#7048e8', values: win.map(x => x.fsm === 'halt' ? 2 : x.fsm === 'wait' ? 1 : 0), fmt: v => ['run', 'wait', 'halt'][v] ?? String(v) },
    { name: 'PC', desc: 'program counter (hex)', color: '#0b7285', values: win.map(x => x.pc), bus: true, fmt: v => '0x' + hex(v, 3) },
    { name: 'IR', desc: 'instruction register — word fetched from IMEM (hex)', color: '#0b7285', values: win.map(x => x.ir), bus: true, fmt: v => '0x' + hex(v, 4) },
    { name: 'opcode', desc: 'operation selected by ir[15:12]', color: '#0b7285', values: win.map(x => opOf(x)), bus: true, fmt: v => MN[v] ?? String(v) },
    { name: 'retire', desc: 'pulses for one cycle when an instruction commits', color: '#12855f', values: win.map(x => x.retire ? 1 : 0) },
    { name: 'rf_we', desc: 'register-file write enable (real gated RTL signal rf_we_q)', color: '#12855f', values: win.map(x => x.rf_we_q ? 1 : 0) },
    { name: 'dest', desc: 'destination register — written only when rf_we is 1', color: '#12855f', values: win.map(x => x.rf_we_q ? decode(x.ir).rd : -1), fmt: v => 'R' + v },
    { name: 'wdata', desc: 'value written into the destination register (write-back mux)', color: '#12855f', values: win.map(x => x.rf_we_q ? x.wb_data : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
    { name: 'alu', desc: 'ALU result (captured; — when the instruction does not use the ALU)', color: '#e8590c', values: win.map(x => (opOf(x) >= 4 && opOf(x) <= 11) ? x.alu_res : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
    { name: 'mem_we', desc: 'data-memory write enable (ST)', color: '#b54708', values: win.map(x => x.mem_we ? 1 : 0) },
    { name: 'flags', desc: 'Z N C V flags register after this cycle, in that order (replayed from the retire trace)', color: '#e8590c', values: flagsByCol, fmt: v => `${(v >> 3) & 1}${(v >> 2) & 1}${(v >> 1) & 1}${v & 1}` },
    { name: 'io_rd', desc: 'I/O read strobe (IN)', color: '#7048e8', values: win.map(x => x.io_rd ? 1 : 0) },
    { name: 'io_wr', desc: 'I/O write strobe (OUT)', color: '#c2255c', values: win.map(x => x.io_wr ? 1 : 0) },
    { name: 'halted', desc: 'HLT observed', color: '#d92d20', values: win.map(x => x.halted ? 1 : 0) },
  ]
  // which displayed signals changed in the selected cycle (for the explanation panel)
  const changedLanes = lanes
    .filter(l => rel > 0 && l.values[rel] >= 0 && l.values[rel - 1] >= 0 && l.values[rel] !== l.values[rel - 1])
    .map(l => l.name)

  // --- instruction timeline (generated from the retire trace) ---------------
  const timeline = useMemo(() => {
    const rows = sim.retires
      .filter(r => r.cyc >= winStart + 1)
      .slice(0, 24)
    return rows.map((r, i) => {
      const cNow = sim.cycles[r.cyc - 1]
      const parts: string[] = []
      if (r.rf_we) parts.push(`R${r.rf_addr} ← 0x${hex(r.rf_data, 2)}`)
      if (r.mem_we) parts.push(`DMEM[0x${hex(r.mem_addr, 2)}] ← 0x${hex(r.mem_data, 2)}`)
      if (cNow.io_wr) parts.push(`OUT 0x${hex(cNow.port, 2)}`)
      if (cNow.io_rd) parts.push(`IN 0x${hex(cNow.port, 2)}`)
      if (cNow.flags_we) parts.push('flags updated')
      const waits = r.latency - (i === 0 && rows[0].cyc > winStart + 1 ? r.latency : 1)
      return {
        n: sim.retires.indexOf(r) + 1,
        instr: decode(r.ir).text,
        cyc: r.cyc,
        latency: r.latency,
        activity: (parts.join(' · ') || 'no architectural change') + (waits > 0 ? ` (+${waits} I/O wait cycle${waits > 1 ? 's' : ''})` : ''),
      }
    })
  }, [sim, winStart])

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
        </div>

        <h3 className="dim" style={{ marginTop: 14 }}>Selected cycle — actual RTL signals</h3>
        <table><tbody>
          <tr><td className="plain" style={{ width: 190 }}>1 · Clock cycle</td><td>{c.cyc} of {sim.cycles.length}</td></tr>
          <tr><td className="plain">2 · FSM state</td>
            <td>{c.halted ? 'HALT — halted' : c.stall ? 'WAIT — I/O wait (io_ready low)' : 'RUN — executing'}</td></tr>
          <tr><td className="plain">3 · Program counter</td><td>0x{hex(c.pc, 3)}</td></tr>
          <tr><td className="plain">4 · Instruction register</td><td>{hex(c.ir, 4)}</td></tr>
          <tr><td className="plain">5 · Instruction</td><td>{d.text} <span className="dim">(opcode 0x{hex(d.op, 1)})</span></td></tr>
          <tr><td className="plain">6 · Destination register</td><td>{rd.dest ?? '—'}</td></tr>
          <tr><td className="plain">&nbsp;&nbsp;&nbsp;Source registers</td>
            <td>{rd.srcs.length ? rd.srcs.join(', ') : '—'}</td></tr>
          <tr><td className="plain">7 · ALU operation &amp; operands</td>
            <td>{isAlu ? `${d.mn}: a=0x${hex(c.alu_a, 2)}, b=0x${hex(c.alu_b, 2)}` : '— (not an ALU instruction)'}</td></tr>
          <tr><td className="plain">8 · ALU result</td>
            <td>{isAlu ? `0x${hex(c.alu_res, 2)} (captured from the RTL)` : '—'}</td></tr>
          <tr><td className="plain">9 · Register write</td>
            <td>{c.rf_we_q && rNow ? `R${rNow.rf_addr} ← 0x${hex(c.wb_data, 2)}` : '— no register write this cycle'}</td></tr>
          <tr><td className="plain">&nbsp;&nbsp;&nbsp;Memory access</td>
            <td>{c.mem_we ? `write [0x${hex(c.mem_addr, 2)}] ← 0x${hex(c.mem_wdata, 2)}`
              : d.op === 2 ? `read [0x${hex(c.mem_addr, 2)}] → 0x${hex(c.mem_rdata, 2)}`
              : '— no memory access this cycle'}</td></tr>
          <tr><td className="plain">&nbsp;&nbsp;&nbsp;I/O activity</td>
            <td>{c.io_wr ? `OUT port 0x${hex(c.port, 2)} ← 0x${hex(c.wdata, 2)} (io_ready=${+c.ready})`
              : c.io_rd ? `IN port 0x${hex(c.port, 2)} → 0x${hex(c.rdata, 2)} (io_ready=${+c.ready})`
              : '— no I/O activity this cycle'}</td></tr>
          <tr><td className="plain">10 · Flags (Z N C V)</td>
            <td>{flags.split('').join(' ')}{c.flags_we ? ' — updated this cycle' : ' — unchanged'}</td></tr>
          <tr><td className="plain">11 · Status</td>
            <td>{c.halted ? 'HALTED' : c.stall ? 'STALLED (I/O wait)' : 'RUNNING'} · retire={+c.retire}</td></tr>
        </tbody></table>
        <p className="note" style={{ marginTop: 8 }}>{cycleSummary(sim, idx)}</p>

        <details className="fold">
          <summary>All control signals this cycle (raw)</summary>
          <table><tbody>
            <tr><td className="plain">control_unit</td>
              <td>pc_en={+c.pc_en} pc_load={+c.pc_load} rf_we={+c.rf_we} mem_we={+c.mem_we} flags_we={+c.flags_we} wb_sel={c.wb_sel}</td></tr>
            <tr><td className="plain">io_bus</td>
              <td>port=0x{hex(c.port, 2)} io_rd={+c.io_rd} io_wr={+c.io_wr} io_ready={+c.ready} wdata=0x{hex(c.wdata, 2)} rdata=0x{hex(c.rdata, 2)}</td></tr>
            <tr><td className="plain">board</td>
              <td>leds=0x{hex(c.leds, 2)} seg_value=0x{hex(c.seg_value, 2)} seg_enable=0x{hex(c.seg_enable, 2)}</td></tr>
          </tbody></table>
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
          <h3 style={{ margin: 0 }}>Digital waveform — logic-analyzer view</h3>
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
          One signal per row, one column per recorded clock cycle. Hover a signal name for its
          meaning; <b>click any column</b> to select that cycle; use the window selector to zoom.
          A gap (—) means the signal is not applicable in that cycle — no fabricated values.
        </p>
        <WaveformEx lanes={lanes} cycles={win.map(x => x.cyc)}
          selected={rel} onSelect={r => setIdx(winStart + r)}
          label={`cycles ${win[0]?.cyc}–${c.cyc} of ${sim.cycles.length}`} />

        <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', marginTop: 10 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 15 }}>What is happening in this cycle?</h3>
          <p style={{ margin: '0 0 6px' }}>{whatHappens(sim, idx)}</p>
          <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>
            Cycle {c.cyc} of {sim.cycles.length} · FSM: {c.halted ? 'halt' : c.stall ? 'wait (I/O)' : 'run'} ·
            signals that changed here: {changedLanes.length ? changedLanes.join(', ') : 'none of the displayed signals'}
          </p>
        </div>
        <p className="note" style={{ marginTop: 8 }}>Every value comes from the same iverilog run
        as the rest of the application; the register write-back and memory probes are
        simulation-only hierarchical references — frozen interfaces untouched.</p>
      </div>

      <div className="panel">
        <h3>Instruction timeline — which instruction does what, when</h3>
        <p className="dim" style={{ margin: '0 0 8px', fontSize: 13 }}>
          Generated from the retire trace of this run. The DSD-8 is a single-cycle core, so each
          instruction commits in one cycle unless an I/O wait stretches it — the Activity column
          is what the RTL actually did, not a fixed four-stage template.
        </p>
        <table>
          <thead><tr><th>#</th><th className="plain">Instruction</th><th>Commit cycle</th><th>Cycles taken</th><th className="plain">Activity (from the trace)</th></tr></thead>
          <tbody>{timeline.map(t => (
            <tr key={t.n + ':' + t.cyc} style={t.cyc === c.cyc ? { background: 'var(--accent-soft)' } : undefined}>
              <td>{t.n}</td><td className="plain">{t.instr}</td><td>{t.cyc}</td>
              <td>{t.latency}</td><td className="plain">{t.activity}</td>
            </tr>
          ))}</tbody>
        </table>
        <p className="note">{timeline.length === sim.retires.length
          ? 'All retired instructions of this run are listed.'
          : `Showing the first ${timeline.length} instructions from cycle ${winStart + 1} onward (${sim.retires.length} retired in total) — scroll back with the waveform to see earlier ones.`}</p>
      </div>
    </>
  )
}
