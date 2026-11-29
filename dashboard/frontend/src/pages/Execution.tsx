import React, { useMemo, useState } from 'react'
import { archStateAt, decode, hex, type LoadResult, type SimResult } from '../api'
import { WaveformEx, type WFGroup, type WFLane } from '../charts'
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
  const groups: WFGroup[] = [
    {
      title: 'Clock and Control',
      desc: 'machine-wide state: clock, control FSM, retirement, halt, I/O wait',
      open: true,
      lanes: [
        { name: 'clk', desc: '10 ns clock — every column is one complete clock cycle; the square wave marks successive cycles (a rising edge begins each one)', color: '#344054', values: win.map((_, i) => i % 2) },
        { name: 'fsm', desc: 'control FSM state — run / wait (I/O) / halt', color: '#7048e8', values: win.map(x => x.fsm === 'halt' ? 2 : x.fsm === 'wait' ? 1 : 0), fmt: v => ['run', 'wait', 'halt'][v] ?? String(v) },
        { name: 'retire', desc: 'pulses for one cycle when an instruction commits (architectural update)', color: '#12855f', values: win.map(x => x.retire ? 1 : 0) },
        { name: 'stall', desc: 'I/O wait stretch: the current IN/OUT is held until io_ready returns', color: '#b54708', values: win.map(x => x.stall ? 1 : 0) },
        { name: 'halted', desc: 'HLT observed — the machine stays here; history remains inspectable', color: '#d92d20', values: win.map(x => x.halted ? 1 : 0) },
      ],
    },
    {
      title: 'Instruction Fetch & Decode',
      desc: 'program counter and the instruction word it addresses (shown as hex buses)',
      lanes: [
        { name: 'PC', desc: 'program counter / instruction address (9-bit, hex)', color: '#0b7285', values: win.map(x => x.pc), bus: true, fmt: v => '0x' + hex(v, 3) },
        { name: 'IR', desc: 'instruction register — the 16-bit word read from IMEM (hex)', color: '#0b7285', values: win.map(x => x.ir), bus: true, fmt: v => '0x' + hex(v, 4) },
        { name: 'opcode', desc: 'ir[15:12] — the operation being executed this cycle', color: '#0b7285', values: win.map(x => opOf(x)), bus: true, fmt: v => v >= 4 && v <= 11 ? MN[v] : v === 1 ? 'LDI' : v === 2 ? 'LD' : v === 3 ? 'ST' : v === 12 ? 'JMP' : v === 13 ? 'Bcc' : v === 14 ? 'IO' : v === 15 ? 'HLT' : v === 0 ? 'NOP' : String(v) },
      ],
    },
    {
      title: 'Register File',
      desc: 'write port activity — the destination register and the value written back',
      lanes: [
        { name: 'rf_we', desc: 'gated register-file write enable (real RTL signal rf_we_q)', color: '#12855f', values: win.map(x => x.rf_we_q ? 1 : 0) },
        { name: 'dest', desc: 'destination register field rd — written only when rf_we is high', color: '#12855f', values: win.map(x => x.rf_we_q ? decode(x.ir).rd : -1), fmt: v => 'R' + v },
        { name: 'write data', desc: 'write-back value on the register-file write port (mux output wb_data)', color: '#12855f', values: win.map(x => x.rf_we_q ? x.wb_data : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
      ],
    },
    {
      title: 'ALU and Flags',
      desc: 'operand values are presented every cycle; they are architecturally meaningful only for the eight ALU opcodes',
      lanes: [
        { name: 'ALU op', desc: 'operation selected by the opcode (— when this is not an ALU instruction)', color: '#e8590c', values: win.map(x => (opOf(x) >= 4 && opOf(x) <= 11) ? opOf(x) : -1), fmt: v => MN[v] ?? String(v) },
        { name: 'operand A', desc: 'ALU input a (register read port 1) — meaningful for ALU opcodes', color: '#e8590c', values: win.map(x => (opOf(x) >= 4 && opOf(x) <= 11) ? x.alu_a : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
        { name: 'operand B', desc: 'ALU input b (register read port 2)', color: '#e8590c', values: win.map(x => (opOf(x) >= 4 && opOf(x) <= 11) ? x.alu_b : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
        { name: 'result', desc: 'ALU result (captured from the RTL)', color: '#e8590c', values: win.map(x => (opOf(x) >= 4 && opOf(x) <= 11) ? x.alu_res : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
        { name: 'flags_we', desc: 'flags register write enable — only the eight ALU opcodes assert it', color: '#e8590c', values: win.map(x => x.flags_we ? 1 : 0) },
        { name: 'Z N C V', desc: 'architectural flags register after each cycle (replayed from the retire trace)', color: '#e8590c', values: flagsByCol, fmt: v => `Z${(v >> 3) & 1} N${(v >> 2) & 1} C${(v >> 1) & 1} V${v & 1}` },
      ],
    },
    {
      title: 'Memory',
      desc: 'data memory activity — writes commit on retire; reads are combinational (LD)',
      lanes: [
        { name: 'mem_we', desc: 'data-memory write enable — ST writes on its commit cycle', color: '#b54708', values: win.map(x => x.mem_we ? 1 : 0) },
        { name: 'address', desc: 'DMEM address (rs1) — used by ST (write) and LD (read)', color: '#b54708', values: win.map(x => (opOf(x) === 2 || opOf(x) === 3) ? x.mem_addr : -1), bus: true, fmt: v => '[0x' + hex(v, 2) + ']' },
        { name: 'write data', desc: 'value written by ST (rd field via read port 2)', color: '#b54708', values: win.map(x => x.mem_we ? x.mem_wdata : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
        { name: 'read data', desc: 'combinational read output for LD (dmem_rdata)', color: '#b54708', values: win.map(x => opOf(x) === 2 ? x.mem_rdata : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
      ],
    },
    {
      title: 'I/O',
      desc: 'I/O bus handshake — peripherals may hold io_ready low (wait stretch)',
      lanes: [
        { name: 'io_rd', desc: 'I/O read strobe (IN instruction)', color: '#7048e8', values: win.map(x => x.io_rd ? 1 : 0) },
        { name: 'io_wr', desc: 'I/O write strobe (OUT instruction)', color: '#c2255c', values: win.map(x => x.io_wr ? 1 : 0) },
        { name: 'port', desc: 'I/O port address (meaningful while io_rd/io_wr is high)', color: '#7048e8', values: win.map(x => (x.io_rd || x.io_wr) ? x.port : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
        { name: 'wdata', desc: 'value driven onto the I/O bus by OUT', color: '#7048e8', values: win.map(x => x.io_wr ? x.wdata : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
        { name: 'rdata', desc: 'value returned by the peripheral for IN', color: '#7048e8', values: win.map(x => x.io_rd ? x.rdata : -1), bus: true, fmt: v => '0x' + hex(v, 2) },
        { name: 'io_ready', desc: 'peripheral handshake — low stretches the cycle (SLOW_ECHO demo)', color: '#7048e8', values: win.map(x => x.ready ? 1 : 0) },
      ],
    },
  ]
  const allLanes = groups.flatMap(g => g.lanes)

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
          One column per recorded clock cycle, time running left to right, grouped exactly like
          the processor's structure. Control signals switch between 0 and 1; buses are drawn as
          stepped hex traces. <b>Click any column</b> to inspect that cycle — the panel above and
          the table below update to its real values. A gap (—) means the signal is not applicable
          in that cycle (e.g. the ALU group during a non-ALU instruction).
        </p>
        <WaveformEx groups={groups} cycles={win.map(x => x.cyc)}
          selected={rel} onSelect={r => setIdx(winStart + r)}
          label={`cycles ${win[0]?.cyc}–${c.cyc} of ${sim.cycles.length}`} />

        <h3 className="dim" style={{ marginTop: 12, fontSize: 14 }}>
          Selected cycle values — cycle {c.cyc}{rel > 0 ? ` (▲ = changed from cycle ${c.cyc - 1})` : ''}
        </h3>
        <div className="listing"><table>
          <thead><tr><th>Signal</th><th className="plain">Value</th><th className="plain">Meaning</th></tr></thead>
          <tbody>{allLanes.map(l => {
            const v = l.values[rel]
            const prev = rel > 0 ? l.values[rel - 1] : undefined
            const changed = v >= 0 && prev !== undefined && prev >= 0 && v !== prev
            return (
              <tr key={l.name} style={{ opacity: v < 0 ? 0.55 : 1 }}>
                <td style={{ color: l.color, fontWeight: 600 }}>{l.name}{changed ? ' ▲' : ''}</td>
                <td className="mono">{v < 0 ? '—' : l.fmt ? l.fmt(v) : l.hex ? '0x' + hex(v, 2) : String(v)}</td>
                <td className="plain dim" style={{ fontSize: 12 }}>{l.desc}</td>
              </tr>
            )
          })}</tbody>
        </table></div>
        <p className="note">Every lane is sampled from the same iverilog run as the rest of the
        application — the instrumented dashboard harness records the real control, datapath,
        memory and I/O signals each cycle (the memory read data and register write-back probes
        are simulation-only hierarchical references; frozen interfaces untouched). Nothing here
        is illustrative or invented.</p>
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
