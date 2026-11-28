import React, { useState } from 'react'
import { decode, hex, type SimResult } from '../api'
import { BarChart } from '../charts'

type Props = { sim: SimResult; idx: number; flagsNow: string; regsAfter: number[] }

// per-component detail text for the clickable architecture diagram
function moduleDetail(sim: SimResult, idx: number, flagsNow: string, regsAfter: number[], id: string): { name: string; rows: [string, string][] } {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const a = isAlu ? c.regs[d.rs1] : 0
  const b = isAlu ? c.regs[d.op <= 10 && d.op !== 11 ? d.rs2 : d.rd] : 0
  const alu = aluEval(d.op, a, b)
  switch (id) {
    case 'pc': return { name: 'prog_counter', rows: [
      ['pc', `0x${hex(c.pc, 3)}`], ['pc_en / pc_load', `${+c.pc_en} / ${+c.pc_load}`],
      ['branch target', `0x${hex(d.addr9, 3)}`], ['wraps at', '0x1FF → 0x000 (9-bit)']] }
    case 'imem': return { name: 'instr_memory', rows: [
      ['IMEM[pc]', hex(c.ir, 4)], ['size', '512 × 16, $readmemh'], ['read', 'combinational (R4)']] }
    case 'decoder': return { name: 'instr_decoder', rows: [
      ['decoded', d.text], ['rd / rs1 / rs2', `${d.rd} / ${d.rs1} / ${d.rs2}`],
      ['imm8 / port', `0x${hex(d.imm8, 2)}`], ['addr9 / cond', `0x${hex(d.addr9, 3)} / ${d.cond}`],
      ['io_dir (IN=0)', String(d.ioDir)] ] }
    case 'rf': return { name: 'register_file', rows: [
      ['R0–R7', regsAfter.map((r: number) => hex(r, 2)).join(' ')],
      ['read port 1', `R${d.rs1} (R18)`], ['read port 2', isAlu ? `R${d.rs2}` : `R${d.rd} (data)`],
      ['write', c.rf_we ? `R${d.rd} ← 0x${hex(wbNow(sim, idx), 2)}` : 'none this cycle'] ] }
    case 'ctrl': return { name: 'control_unit', rows: [
      ['pc_en / pc_load', `${+c.pc_en} / ${+c.pc_load}`], ['rf_we / mem_we', `${+c.rf_we} / ${+c.mem_we}`],
      ['io_rd / io_wr', `${+c.io_rd} / ${+c.io_wr}`], ['flags_we / wb_sel', `${+c.flags_we} / ${c.wb_sel}`],
      ['state', c.halted ? 'HALTED' : c.stall ? 'stalled (io_ready=0)' : 'running'],
      ['retire', String(+c.retire)] ] }
    case 'flags': return { name: 'flags_reg', rows: [
      ['Z N C V', flagsNow.split('').join(' ')], ['flags_we', String(+c.flags_we)],
      ['updates on', 'ADD SUB AND OR XOR SHL SHR CMP only']] }
    case 'alu': return { name: 'alu', rows: isAlu ? [
      ['operation', d.mn], ['a / b', `0x${hex(a, 2)} / 0x${hex(b, 2)}`],
      ['result', `0x${hex(alu.result, 2)}`], ['C / V', `${alu.c} / ${alu.v}`],
      ['adder', 'single shared 9-bit adder (R15)'] ] : [['state', 'idle (non-ALU instruction)']] }
    case 'dmem': return { name: 'data_memory', rows: [
      ['write this cycle', c.mem_we ? `[0x${hex(addrOf(sim, idx), 2)}] ← 0x${hex(wdataOf(sim, idx), 2)}` : 'none'],
      ['initial state', '256 bytes zero-filled (R16)'], ['read', 'combinational']] }
    case 'iobus': return { name: 'io_bus', rows: [
      ['port', `0x${hex(c.port, 2)}`], ['io_rd / io_wr', `${+c.io_rd} / ${+c.io_wr}`],
      ['io_ready', String(+c.ready)], ['leds / seg', `0x${hex(c.leds, 2)} · 0x${hex(c.seg_value, 2)}/${hex(c.seg_enable, 2)}`]] }
    case 'periph': return { name: 'peripherals (reference models)', rows: [
      ['UART TX so far', JSON.stringify(sim.uart.slice(0, sim.uart.filter((_, i) => i <= idx).length))],
      ['SLOW_ECHO', 'port 0x40: stalls 0–7 cycles (io_ready handshake)'],
      ['supplied by', 'sim/peripherals.v — a fault here is never a CPU fault']] }
    default: return { name: 'select a component', rows: [] }
  }
}
function aluEval(op: number, a: number, b: number) {
  const doSub = op === 5 || op === 11
  const addend = doSub ? (~b & 0xFF) : b
  const sum = a + addend + (doSub ? 1 : 0)
  const res = sum & 0xFF
  const c = (sum >> 8) & 1
  const v = ((a & 0x80) === ((doSub ? ~b : b) & 0x80)) && ((res & 0x80) !== (a & 0x80)) ? 1 : 0
  let result = res, carry = c
  if (op === 9) { result = (a << 1) & 0xFF; carry = (a >> 7) & 1 }
  if (op === 10) { result = (a >> 1) & 0x7F; carry = a & 1 }
  if (op === 6) result = a & b
  if (op === 7) result = a | b
  if (op === 8) result = a ^ b
  if (op < 4 || op > 11) { result = 0; carry = 0 }
  return { result, c, v }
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

// Architecture — the block diagram; clicking a component selects it and shows
// its details below. Detailed signals stay hidden until a box is selected.
export function ArchitecturePage({ sim, idx, flagsNow, regsAfter }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const [sel, setSel] = useState<string | null>(null)
  const detail = sel ? moduleDetail(sim, idx, flagsNow, regsAfter, sel) : null
  const box = (id: string, x: number, y: number, w: number, h: number, title: string, value: string) => (
    <g key={id} onClick={() => setSel(id)} style={{ cursor: 'pointer' }}>
      <rect x={x} y={y} width={w} height={h} rx="7" fill={sel === id ? 'var(--accent-soft)' : '#ffffff'}
        stroke={sel === id ? '#0b7285' : '#b9cdd8'} strokeWidth={sel === id ? 2 : 1} />
      <text x={x + 10} y={y + 18} fill="#64748b" fontSize="10" letterSpacing="0.5">{title}</text>
      <text x={x + 10} y={y + 36} fill={sel === id ? '#0b7285' : '#1f2d3d'} fontSize="12.5"
        fontFamily="Consolas, monospace">{value}</text>
    </g>
  )
  const arrow = (x1: number, y1: number, x2: number, y2: number, label?: string) => (
    <g key={`${x1}${y1}${x2}${y2}`}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#9db0c0" strokeWidth="1.1" markerEnd="url(#arw)" />
      {label && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 3} fill="#98a2b3" fontSize="9" textAnchor="middle">{label}</text>}
    </g>
  )
  return (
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
        {box('alu', 655, 115, 160, 52, 'ALU 8-bit', (d.op >= 4 && d.op <= 11)
          ? `0x${hex(aluEval(d.op, c.regs[d.rs1] ?? 0, c.regs[d.rs2] ?? 0).result, 2)}` : 'idle')}
        {box('dmem', 515, 205, 180, 52, 'DATA MEMORY 256×8', c.mem_we ? `WRITE [${hex(addrOf(sim, idx), 2)}]` : 'idle')}
        {box('iobus', 325, 205, 160, 52, 'I/O BUS', `port ${hex(c.port, 2)} · ready ${+c.ready}`)}
        {box('periph', 140, 205, 160, 52, 'PERIPHERALS', `leds ${hex(c.leds, 2)}`)}
        {arrow(140, 51, 170, 51, 'pc')}
        {arrow(295, 51, 325, 51, 'instr')}
        {arrow(485, 51, 515, 51, 'rd,rs1,rs2')}
        {arrow(405, 77, 405, 115, 'opcode, cond')}
        {arrow(405, 167, 405, 205, 'io_rd/io_wr · ready')}
        {arrow(485, 231, 515, 231, 'rdata')}
        <text x={15} y={290} fill="#98a2b3" fontSize="10.5">
          single-cycle core with an I/O wait stretch · wb mux returns ALU / DMEM / imm8 / io_rdata to the register file
        </text>
      </svg>
      {detail ? (
        <div style={{ marginTop: 6 }}>
          <h3>{detail.name}</h3>
          <table><tbody>
            {detail.rows.map(([k, v]) => <tr key={k}><td className="plain" style={{ width: 220 }}>{k}</td><td>{v}</td></tr>)}
          </tbody></table>
        </div>
      ) : (
        <p className="note">The highlighted live values come from cycle {c.cyc} of the actual
        simulation. Select a component above to see its current inputs, outputs and state.</p>
      )}
    </div>
  )
}

// Components — the same per-module view as a single table (kept as its own
// navigation item for instructors who prefer the tabular overview).
export function ComponentsPage({ sim, idx, flagsNow, regsAfter }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const alu = aluEval(d.op, c.regs[d.rs1] ?? 0, c.regs[d.rs2] ?? 0)
  return (
    <div className="panel">
      <h3>Components — cycle {c.cyc}</h3>
      <table><tbody>
        <tr><td className="plain" style={{ width: 200 }}>prog_counter</td><td>pc=0x{hex(c.pc, 3)} pc_en={+c.pc_en} pc_load={+c.pc_load} branch_target=0x{hex(d.addr9, 3)}</td></tr>
        <tr><td className="plain">instr_memory</td><td>IMEM[0x{hex(c.pc, 3)}] = {hex(c.ir, 4)}</td></tr>
        <tr><td className="plain">instr_decoder</td><td>op={d.op} rd={d.rd} rs1={d.rs1} rs2={d.rs2} imm8=0x{hex(d.imm8, 2)} io_dir={d.ioDir}</td></tr>
        <tr><td className="plain">control_unit</td><td>pc_en={+c.pc_en} pc_load={+c.pc_load} rf_we={+c.rf_we} mem_we={+c.mem_we} io_rd={+c.io_rd} io_wr={+c.io_wr} flags_we={+c.flags_we} wb_sel={c.wb_sel} halted={+c.halted} retire={+c.retire}</td></tr>
        <tr><td className="plain">register_file</td><td>[{regsAfter.map(r => hex(r, 2)).join(' ')}] (architectural, after this cycle)</td></tr>
        <tr><td className="plain">alu</td><td>{isAlu ? `a=0x${hex(c.regs[d.rs1] ?? 0, 2)} b=0x${hex(c.regs[d.rs2] ?? 0, 2)} → 0x${hex(alu.result, 2)} Z=${resZero(alu.result)} N=${(alu.result >> 7) & 1} C=${alu.c} V=${alu.v}` : 'idle'}</td></tr>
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
const resZero = (r: number) => (r === 0 ? 1 : 0)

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
          <div className="card"><div className="k">I/O stall cycles</div><div className="v">{p.stall_cycles}</div></div>
          <div className="card"><div className="k">Simulated time</div><div className="v small">{p.simulated_ns} ns</div></div>
        </div>
        <p className="note">Single-cycle core: CPI ≈ 1.0; extra cycles come only from I/O waits
        (io_ready low on SLOW_ECHO) and the single post-HLT frozen cycle. Simulated time uses
        the 10 ns simulation clock and is distinct from wall-clock simulation duration.</p>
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
