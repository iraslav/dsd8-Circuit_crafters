import React, { useState } from 'react'
import { decode, hex, type SimResult } from '../api'
import { BarChart } from '../charts'
import { CycleToolbar, type NavMode } from '../CycleToolbar'

type Props = {
  sim: SimResult; idx: number; flagsNow: string; regsAfter: number[]
  setIdx?: (i: number) => void
  playing?: boolean; setPlaying?: (b: boolean) => void
  speed?: number; setSpeed?: (n: number) => void
  mode?: NavMode; setMode?: (m: NavMode) => void
}

// per-component detail text for the clickable architecture diagram
function moduleDetail(sim: SimResult, idx: number, flagsNow: string, regsAfter: number[], id: string): { name: string; desc: string; rows: [string, string][] } {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  switch (id) {
    case 'pc': return { name: 'prog_counter', desc: 'Holds the 9-bit program counter: increments on every committed cycle, loads branch_addr on a taken branch, freezes when pc_en is low (HLT or an I/O wait).', rows: [
      ['pc', `0x${hex(c.pc, 3)}`], ['pc_en / pc_load', `${+c.pc_en} / ${+c.pc_load}`],
      ['branch target', `0x${hex(d.addr9, 3)}`], ['wraps at', '0x1FF → 0x000 (9-bit)']] }
    case 'imem': return { name: 'instr_memory', desc: '512×16 read-only memory loaded from a hex image; returns the instruction word combinationally during the fetch.', rows: [
      ['IMEM[pc]', hex(c.ir, 4)], ['size', '512 × 16, $readmemh'], ['read', 'combinational (R4)']] }
    case 'decoder': return { name: 'instr_decoder', desc: 'Purely combinational field extraction: slices opcode, rd, rs1, rs2, imm8, addr9, cond, port and io_dir unconditionally — overlaps included, never inspecting the opcode.', rows: [
      ['decoded', d.text], ['rd / rs1 / rs2', `${d.rd} / ${d.rs1} / ${d.rs2}`],
      ['imm8 / port', `0x${hex(d.imm8, 2)}`], ['addr9 / cond', `0x${hex(d.addr9, 3)} / ${d.cond}`],
      ['io_dir (IN=0)', String(d.ioDir)] ] }
    case 'rf': return { name: 'register_file', desc: 'Eight 8-bit registers with two combinational read ports and one synchronous write port. Reading and writing the same register in one cycle returns the OLD value (R14).', rows: [
      ['R0–R7', regsAfter.map((r: number) => hex(r, 2)).join(' ')],
      ['read port 1', `R${d.rs1} (R18)`], ['read port 2', isAlu ? `R${d.rs2}` : `R${d.rd} (data)`],
      ['write', c.rf_we ? `R${d.rd} ← 0x${hex(wbNow(sim, idx), 2)}` : 'none this cycle'] ] }
    case 'ctrl': return { name: 'control_unit', desc: 'Single-cycle control: decodes the opcode into the §6.2 control word, computes branch decisions from cond and the current flags, and stretches IN/OUT while io_ready is low — nothing else in the machine moves during a wait.', rows: [
      ['pc_en / pc_load', `${+c.pc_en} / ${+c.pc_load}`], ['rf_we / mem_we', `${+c.rf_we} / ${+c.mem_we}`],
      ['io_rd / io_wr', `${+c.io_rd} / ${+c.io_wr}`], ['flags_we / wb_sel', `${+c.flags_we} / ${c.wb_sel}`],
      ['state', c.halted ? 'HALTED' : c.stall ? 'stalled (io_ready=0)' : 'running'],
      ['retire', String(+c.retire)] ] }
    case 'flags': return { name: 'flags_reg', desc: 'The architectural Z, N, C, V registers. Updated only by the eight ALU opcodes (ADD SUB AND OR XOR SHL SHR CMP); every other instruction — including loads and branches — leaves them untouched.', rows: [
      ['Z N C V', flagsNow.split('').join(' ')], ['flags_we', String(+c.flags_we)],
      ['updates on', 'ADD SUB AND OR XOR SHL SHR CMP only']] }
    case 'alu': return { name: 'alu', desc: 'Purely combinational, one shared 9-bit adder for ADD and SUB/CMP (a + ~b + 1), logical shifts with carry, C=1 meaning no borrow after subtraction.', rows: isAlu ? [
      ['operation', d.mn], ['a / b', `0x${hex(c.alu_a, 2)} / 0x${hex(c.alu_b, 2)}`],
      ['result', `0x${hex(c.alu_res, 2)}`], ['C / V', `${+c.alu_c} / ${+c.alu_v}`],
      ['adder', 'single shared 9-bit adder (R15)'] ] : [['state', 'idle (non-ALU instruction)']] }
    case 'dmem': return { name: 'data_memory', desc: '256×8 read/write memory with combinational read and synchronous write, zero-filled at time 0 so never-written locations read 0x00 (R16).', rows: [
      ['write this cycle', c.mem_we ? `[0x${hex(addrOf(sim, idx), 2)}] ← 0x${hex(wdataOf(sim, idx), 2)}` : 'none'],
      ['initial state', '256 bytes zero-filled (R16)'], ['read', 'combinational']] }
    case 'iobus': return { name: 'io_bus', desc: 'Decodes ports 0x00–0x1F on-board (switches, buttons, LEDs, 7-segment) and forwards everything from 0x20 up to the reference peripherals, gating io_ready. No port can stall the CPU forever.', rows: [
      ['port', `0x${hex(c.port, 2)}`], ['io_rd / io_wr', `${+c.io_rd} / ${+c.io_wr}`],
      ['io_ready', String(+c.ready)], ['leds / seg', `0x${hex(c.leds, 2)} · 0x${hex(c.seg_value, 2)}/${hex(c.seg_enable, 2)}`]] }
    case 'periph': return { name: 'peripherals (reference models)', desc: 'The instructor-supplied UART, timer and SLOW_ECHO models. SLOW_ECHO (port 0x40) deliberately holds io_ready low for 0–7 cycles so the handshake is exercised; a fault here is never a CPU fault.', rows: [
      ['UART TX so far', JSON.stringify(sim.uart.slice(0, sim.uart.filter((_, i) => i <= idx).length))],
      ['SLOW_ECHO', 'port 0x40: stalls 0–7 cycles (io_ready handshake)'],
      ['supplied by', 'sim/peripherals.v — a fault here is never a CPU fault']] }
    default: return { name: 'select a component', desc: 'Click a block in the diagram to see what it does and what it is doing in this cycle.', rows: [] }
  }
}
function wbNow(sim: SimResult, idx: number): number {
  const c = sim.cycles[idx]
  const r = sim.retires.find(r => r.cyc === c.cyc)
  return r?.rf_we ? r.rf_data : 0
}
function addrOf(sim: SimResult, idx: number): number {
  const c = sim.cycles[idx]
  const r = sim.retires.find(r => r.cyc === c.cyc)
  return r?.mem_addr ?? 0
}
function wdataOf(sim: SimResult, idx: number): number {
  const c = sim.cycles[idx]
  const r = sim.retires.find(r => r.cyc === c.cyc)
  return r?.mem_data ?? 0
}

// Architecture — cycle-aware block diagram with a navigation toolbar. A
// component or bus carries the accent outline ONLY when it is genuinely
// active in the displayed cycle; nothing is highlighted while halted.
export function ArchitecturePage({ sim, idx, setIdx, playing, setPlaying, speed, setSpeed, mode, setMode, flagsNow, regsAfter }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const running = !c.halted
  const act: Record<string, boolean> = running ? {
    pc: c.pc_en, imem: true, decoder: true,
    rf: c.rf_we, ctrl: true, flags: c.flags_we,
    alu: isAlu, dmem: c.mem_we, iobus: c.io_rd || c.io_wr,
    periph: c.io_rd || c.io_wr, wb: c.rf_we,
  } : {}
  const [sel, setSel] = useState<string | null>(null)
  const detail = sel ? moduleDetail(sim, idx, flagsNow, regsAfter, sel) : null
  const box = (id: string, x: number, y: number, w: number, h: number, title: string, value: string) => {
    const isActive = !!act[id]
    const isSel = sel === id
    return (
      <g key={id} onClick={() => setSel(id)} style={{ cursor: 'pointer' }}>
        <rect x={x} y={y} width={w} height={h} rx="7"
          fill={isActive ? 'var(--accent-soft)' : '#ffffff'}
          stroke={isActive || isSel ? '#0b7285' : '#b9cdd8'}
          strokeWidth={isActive || isSel ? 2 : 1}
          strokeDasharray={isSel && !isActive ? '4 3' : undefined} />
        <text x={x + 10} y={y + 18} fill="#64748b" fontSize="10" letterSpacing="0.5">{title}</text>
        <text x={x + 10} y={y + 36} fill={isActive ? '#0b7285' : '#1f2d3d'} fontSize="12.5"
          fontFamily="Consolas, monospace">{value}</text>
      </g>
    )
  }
  const arrow = (id: string, dAttr: string, label: string, lx: number, ly: number, active?: boolean) => (
    <g key={id}>
      <path d={dAttr} fill="none"
        stroke={active ? '#0b7285' : '#9db0c0'} strokeWidth={active ? 2 : 1.1}
        markerEnd="url(#arw)" />
      <text x={lx} y={ly} fill={active ? '#0b7285' : '#98a2b3'} fontSize="9" textAnchor="middle">{label}</text>
    </g>
  )
  const retireCycs = sim.retires.map(r => r.cyc)
  return (
    <>
      <div className="panel">
        <h3>Cycle navigation</h3>
        <CycleToolbar idx={idx} total={sim.cycles.length} setIdx={setIdx!}
          playing={playing!} setPlaying={setPlaying!} speed={speed!} setSpeed={setSpeed!}
          mode={mode!} setMode={setMode!}
          fsm={c.fsm} instr={d.text} pc={c.pc} retireCycs={retireCycs} />
      </div>
      <div className="panel">
        <h3>Processor architecture — cycle {c.cyc} · click a component to inspect it</h3>
        <svg viewBox="0 0 900 340" className="chart">
          <defs><marker id="arw" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7" fill="none" stroke="#9db0c0" /></marker></defs>
          {box('pc', 15, 25, 125, 52, 'PROGRAM COUNTER', `0x${hex(c.pc, 3)}`)}
          {box('imem', 170, 25, 125, 52, 'IMEM 512×16', hex(c.ir, 4))}
          {box('decoder', 325, 25, 160, 52, 'INSTR DECODER', d.text)}
          {box('rf', 515, 25, 180, 52, 'REGISTER FILE', `R${d.rs1}=${hex(c.regs[d.rs1] ?? 0, 2)} R${d.rs2}=${hex(c.regs[d.rs2] ?? 0, 2)}`)}
          {box('ctrl', 325, 115, 160, 52, 'CONTROL UNIT', c.stall ? 'stalled' : c.halted ? 'HALTED' : 'commit')}
          {box('flags', 515, 115, 110, 52, 'FLAGS', `Z N C V = ${flagsNow.split('').join('')}`)}
          {box('alu', 655, 115, 160, 52, 'ALU 8-bit', isAlu
            ? `0x${hex(c.alu_res, 2)} (a=${hex(c.alu_a, 2)} b=${hex(c.alu_b, 2)})` : 'idle')}
          {box('dmem', 515, 205, 180, 52, 'DATA MEMORY 256×8', c.mem_we ? `WRITE [${hex(addrOf(sim, idx), 2)}]` : 'idle')}
          {box('iobus', 325, 205, 160, 52, 'I/O BUS', `port ${hex(c.port, 2)} · ready ${+c.ready}`)}
          {box('periph', 140, 205, 160, 52, 'PERIPHERALS', `leds ${hex(c.leds, 2)}`)}
          {arrow('a-pc', 'M140,51 L170,51', 'pc', 155, 44, running)}
          {arrow('a-instr', 'M295,51 L325,51', 'instr', 310, 44, running)}
          {arrow('a-fields', 'M485,51 L515,51', 'rd,rs1,rs2', 500, 44, running)}
          {arrow('a-op', 'M405,77 L405,115', 'opcode, cond', 455, 96, running)}
          {arrow('a-io', 'M405,167 L405,205', 'io_rd/io_wr · ready', 460, 186, c.io_rd || c.io_wr)}
          {arrow('a-mem', 'M485,231 L515,231', 'mem write', 500, 224, c.mem_we)}
          {arrow('a-alu', 'M655,141 L625,141', 'z,n,c,v', 640, 134, isAlu && c.flags_we)}
          <text x={15} y={290} fill="#98a2b3" fontSize="10.5">
            accent = genuinely active this cycle (drives state or the bus) · grey = idle ·
            nothing is highlighted while the processor is halted
          </text>
        </svg>
        {detail ? (
          <div style={{ marginTop: 6 }}>
            <h3>{detail.name}</h3>
            <p className="dim" style={{ margin: '0 0 8px', fontSize: 13 }}>{detail.desc}</p>
            <table><tbody>
              {detail.rows.map(([k, v]) => <tr key={k}><td className="plain" style={{ width: 220 }}>{k}</td><td>{v}</td></tr>)}
            </tbody></table>
        </div>
      ) : (
        <p className="note">The live values come from cycle {c.cyc} of the actual
        simulation — including the ALU inputs and result captured by the testbench
        instrumentation. Select a component above to inspect it.</p>
      )}
      </div>
    </>
  )
}

// Components — the same per-module view as a single table (kept as its own
// navigation item for instructors who prefer the tabular overview).
export function ComponentsPage({ sim, idx, flagsNow, regsAfter }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  return (
    <div className="panel">
      <h3>Components — cycle {c.cyc}</h3>
      <table><tbody>
        <tr><td className="plain" style={{ width: 200 }}>prog_counter</td><td>pc=0x{hex(c.pc, 3)} pc_en={+c.pc_en} pc_load={+c.pc_load} branch_target=0x{hex(d.addr9, 3)}</td></tr>
        <tr><td className="plain">instr_memory</td><td>IMEM[0x{hex(c.pc, 3)}] = {hex(c.ir, 4)}</td></tr>
        <tr><td className="plain">instr_decoder</td><td>op={d.op} rd={d.rd} rs1={d.rs1} rs2={d.rs2} imm8=0x{hex(d.imm8, 2)} io_dir={d.ioDir}</td></tr>
        <tr><td className="plain">control_unit</td><td>pc_en={+c.pc_en} pc_load={+c.pc_load} rf_we={+c.rf_we} mem_we={+c.mem_we} io_rd={+c.io_rd} io_wr={+c.io_wr} flags_we={+c.flags_we} wb_sel={c.wb_sel} halted={+c.halted} retire={+c.retire}</td></tr>
        <tr><td className="plain">register_file</td><td>[{regsAfter.map(r => hex(r, 2)).join(' ')}] (architectural, after this cycle)</td></tr>
        <tr><td className="plain">alu</td><td>{isAlu ? `a=0x${hex(c.alu_a, 2)} b=0x${hex(c.alu_b, 2)} → 0x${hex(c.alu_res, 2)} Z=${+c.alu_z} N=${+c.alu_n} C=${+c.alu_c} V=${+c.alu_v} (captured)` : 'idle'}</td></tr>
        <tr><td className="plain">flags_reg</td><td>Z N C V = {flagsNow} · flags_we={+c.flags_we}</td></tr>
        <tr><td className="plain">data_memory</td><td>we={+c.mem_we}{c.mem_we ? ` [0x${hex(addrOf(sim, idx), 2)}] ← 0x${hex(wdataOf(sim, idx), 2)}` : ''}</td></tr>
        <tr><td className="plain">io_bus</td><td>port=0x{hex(c.port, 2)} io_rd={+c.io_rd} io_wr={+c.io_wr} io_ready={+c.ready} leds=0x{hex(c.leds, 2)}</td></tr>
        <tr><td className="plain">peripherals</td><td>UART TX: {JSON.stringify(sim.uart.slice(0, sim.uart.filter((_, i) => i <= idx).length))}</td></tr>
      </tbody></table>
      <p className="note">One row per RTL module; every value is sampled from the actual
      simulation of this cycle. See <b>Architecture</b> for the block-diagram view.</p>
    </div>
  )
}

// Performance — a few measured numbers, one chart, one table.
export function PerformancePage({ sim }: { sim: SimResult }) {
  const p = sim.perf
  const items = Object.entries(p.per_opcode).map(([k, v]) => ({
    label: `${decode(parseInt(k, 16) << 12).mn} (${k})`, value: v.count,
  }))
  return (
    <>
      <div className="panel">
        <h3>Performance (measured)</h3>
        <div className="kpis">
          <div className="card"><div className="k">Total clock cycles</div><div className="v">{p.total_cycles}</div></div>
          <div className="card"><div className="k">Instructions retired</div><div className="v">{p.retired}</div></div>
          <div className="card"><div className="k">Average CPI</div><div className="v">{p.cpi ?? '—'}</div></div>
          <div className="card"><div className="k">I/O wait cycles</div><div className="v">{p.stall_cycles}</div></div>
          <div className="card"><div className="k">Simulated time</div><div className="v small">{p.simulated_ns} ns</div></div>
        </div>
        <p className="note">
          <b>Measurement convention:</b> cycles are counted from the first fetch after reset
          release through the cycle in which <span className="mono">halted</span> is observed —
          reset cycles are excluded, the single post-HLT cycle is included, and I/O waits are
          included. <b>CPI = total clock cycles ÷ retired instructions</b>. "I/O wait cycles"
          counts the cycles where the current instruction is an IN/OUT and
          <span className="mono"> io_ready</span> is low. All figures come from the same
          simulation run as the rest of this page.
        </p>
        <p className="note">
          Single-cycle core: CPI ≈ 1.0; extra cycles come only from I/O waits
          (io_ready low on SLOW_ECHO) and the single post-HLT frozen cycle. Simulated time uses
          the 10 ns simulation clock and is distinct from wall-clock simulation duration.
        </p>
      </div>
      <div className="row">
        <div className="panel col"><h3>Instruction mix</h3><BarChart items={items} color="#0b7285" /></div>
        <div className="panel col">
          <h3>Cycles per instruction (by opcode)</h3>
          <table>
            <thead><tr><th className="plain">Opcode</th><th className="plain">Count</th><th className="plain">Avg cycles</th></tr></thead>
            <tbody>{Object.entries(p.per_opcode).map(([k, v]) => (
              <tr key={k}><td>{decode(parseInt(k, 16) << 12).mn} ({k})</td><td>{v.count}</td><td>{v.avg_cycles}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </>
  )
}
