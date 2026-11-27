import React from 'react'
import { decode, hex, type SimResult } from '../api'
import { BarChart } from '../charts'

type Props = { sim: SimResult; idx: number; flagsNow: string; regsAfter: number[] }

// Processor Architecture — live block diagram of the datapath + control.
export function ArchitecturePage({ sim, idx, flagsNow }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const a = isAlu ? c.regs[d.rs1] : 0
  const b = isAlu ? c.regs[d.op <= 10 && d.op !== 11 ? d.rs2 : d.rd] : 0
  const wbNames = ['ALU', 'DMEM', 'imm8', 'io_rdata']
  const box = (x: number, y: number, w: number, h: number, title: string, lines: React.ReactNode, hot?: boolean) => (
    <g key={title}>
      <rect x={x} y={y} width={w} height={h} rx="7" fill="#eef6f9"
        stroke={hot ? '#0b7285' : '#b9cdd8'} strokeWidth={hot ? 2.2 : 1} />
      <text x={x + 10} y={y + 16} fill="#64748b" fontSize="10.5" letterSpacing="1">{title}</text>
      {lines}
    </g>
  )
  const val = (x: number, y: number, s: string, strong?: boolean) => (
    <text key={y + s} x={x} y={y} fill={strong ? '#0b7285' : '#1f2d3d'} fontSize="12"
      fontFamily="Consolas, monospace">{s}</text>
  )
  const arrow = (x1: number, y1: number, x2: number, y2: number, label?: string) => (
    <g key={`${x1}${y1}${x2}${y2}`}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7d95a8" strokeWidth="1.2" markerEnd="url(#arw)" />
      {label && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} fill="#64748b" fontSize="9.5" textAnchor="middle">{label}</text>}
    </g>
  )
  return (
    <div className="panel">
      <h3>Processor architecture — live at cycle {c.cyc}</h3>
      <svg viewBox="0 0 900 400" className="chart">
        <defs><marker id="arw" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7" fill="none" stroke="#7d95a8" /></marker></defs>
        {box(20, 50, 130, 64, 'PROGRAM COUNTER', [val(30, 86, `0x${hex(c.pc, 3)}`, true), val(30, 102, `pc_en=${+c.pc_en} load=${+c.pc_load}`)])}
        {box(190, 50, 130, 64, 'IMEM 512×16', [val(200, 102, `@0x${hex(c.pc, 3)} = ${hex(c.ir, 4)}`, true)])}
        {box(360, 40, 170, 92, 'INSTR DECODER', [
          val(370, 76, d.text, true),
          val(370, 94, `rd=${d.rd} rs1=${d.rs1} rs2=${d.rs2}`),
          val(370, 110, `imm8=0x${hex(d.imm8, 2)} addr9=0x${hex(d.addr9, 3)}`),
        ])}
        {box(570, 30, 160, 108, 'REGISTER FILE', [
          val(580, 66, `R${d.rs1}=0x${hex(c.regs[d.rs1] ?? 0, 2)}  R${d.rs2}=0x${hex(c.regs[d.rs2] ?? 0, 2)}`),
          val(580, 84, c.rf_we ? `WRITE R${d.rd} <= 0x${hex(wbNow(sim, idx), 2)}` : 'no write this cycle', c.rf_we),
          val(580, 102, `R0..R7: ${c.regs.map(r => hex(r, 2)).join(' ')}`),
        ])}
        {box(360, 170, 170, 96, 'CONTROL UNIT', [
          val(370, 200, `pc_en=${+c.pc_en} pc_load=${+c.pc_load} rf_we=${+c.rf_we} mem_we=${+c.mem_we}`, true),
          val(370, 216, `io_rd=${+c.io_rd} io_wr=${+c.io_wr} wb_sel=${wbNames[c.wb_sel]}`),
          val(370, 232, c.stall ? 'STALLED: io_ready=0' : c.halted ? 'HALTED' : 'commit this cycle', !!(c.stall || c.halted)),
        ])}
        {box(570, 160, 120, 62, 'FLAGS', [val(580, 196, `Z N C V = ${flagsNow.split('').join(' ')}`, true)])}
        {box(730, 160, 150, 62, 'ALU 8-bit', isAlu ? [
          val(740, 188, `a=0x${hex(a, 2)} b=0x${hex(b, 2)}`),
          val(740, 206, `result=0x${hex(aluEval(d.op, a, b).result, 2)} C=${aluEval(d.op, a, b).c} V=${aluEval(d.op, a, b).v}`, true),
        ] : [val(740, 196, 'idle (non-ALU instruction)')])}
        {box(570, 260, 160, 62, 'DATA MEMORY 256×8', [
          val(580, 290, c.mem_we ? `WRITE [0x${hex(addrOf(sim, idx), 2)}] <= 0x${hex(wdataOf(sim, idx), 2)}` : 'no write this cycle', c.mem_we),
        ])}
        {box(360, 290, 170, 62, 'I/O BUS', [
          val(370, 320, `port=0x${hex(c.port, 2)} rd=${+c.io_rd} wr=${+c.io_wr} ready=${+c.ready}`),
        ])}
        {box(150, 290, 170, 62, 'PERIPHERALS (ref)', [
          val(160, 320, `LEDs=0x${hex(c.leds, 2)} SEG=0x${hex(c.seg_value, 2)}/${hex(c.seg_enable, 2)}`),
        ])}
        {arrow(150, 82, 190, 82, 'pc[8:0]')}
        {arrow(320, 82, 360, 82, 'instr[15:0]')}
        {arrow(530, 82, 570, 82, 'rd,rs1,rs2')}
        {arrow(445, 132, 445, 170, 'opcode, cond')}
        {arrow(445, 266, 445, 290, 'io_rd/io_wr/ready')}
        {arrow(530, 300, 570, 300, '')}
        <text x={20} y={382} fill="#64748b" fontSize="10.5">accent outline = signals active this cycle · values sampled from the actual simulation of cycle {c.cyc}</text>
      </svg>
      <div className="note">Register-file routing per R18 (§6.3): read port 1 = rs1 for every
      register-operand instruction; port 2 = rs2 (R-type) or rd (ST/OUT data). Write-back comes
      from the {wbNames[c.wb_sel]} path when rf_we is high.</div>
    </div>
  )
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

// Components — one card per RTL module with its real inputs/outputs that cycle.
export function ComponentsPage({ sim, idx, flagsNow, regsAfter }: Props) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const alu = aluEval(d.op, c.regs[d.rs1] ?? 0, c.regs[d.rs2] ?? 0)
  return (
    <div className="panel">
      <h3>Module inspector — cycle {c.cyc}</h3>
      <table><tbody>
        <tr><td className="plain">prog_counter</td><td>pc=0x{hex(c.pc, 3)} pc_en={+c.pc_en} pc_load={+c.pc_load} branch_target=0x{hex(d.addr9, 3)}</td></tr>
        <tr><td className="plain">instr_memory</td><td>IMEM[0x{hex(c.pc, 3)}] = {hex(c.ir, 4)}</td></tr>
        <tr><td className="plain">instr_decoder</td><td>op={d.op} rd={d.rd} rs1={d.rs1} rs2={d.rs2} imm8=0x{hex(d.imm8, 2)} io_dir={d.ioDir}</td></tr>
        <tr><td className="plain">control_unit</td><td>pc_en={+c.pc_en} pc_load={+c.pc_load} rf_we={+c.rf_we} mem_we={+c.mem_we} io_rd={+c.io_rd} io_wr={+c.io_wr} flags_we={+c.flags_we} wb_sel={c.wb_sel} halted={+c.halted} retire={+c.retire}</td></tr>
        <tr><td className="plain">register_file</td><td>[{regsAfter.map(r => hex(r, 2)).join(' ')}] (architectural, after this cycle)</td></tr>
        <tr><td className="plain">alu</td><td>{isAlu ? `a=0x${hex(c.regs[d.rs1] ?? 0, 2)} b=0x${hex(c.regs[d.rs2] ?? 0, 2)} → result=0x${hex(alu.result, 2)} Z=${resZero(alu.result)} N=${(alu.result >> 7) & 1} C=${alu.c} V=${alu.v}` : 'idle'}</td></tr>
        <tr><td className="plain">flags_reg</td><td>Z N C V = {flagsNow} · flags_we={+c.flags_we} (updates only on the eight ALU opcodes)</td></tr>
        <tr><td className="plain">data_memory</td><td>we={+c.mem_we}{c.mem_we ? ` [0x${hex(addrOf(sim, idx), 2)}] ← 0x${hex(wdataOf(sim, idx), 2)}` : ''}</td></tr>
        <tr><td className="plain">io_bus</td><td>port=0x{hex(c.port, 2)} io_rd={+c.io_rd} io_wr={+c.io_wr} io_ready={+c.ready} leds=0x{hex(c.leds, 2)} seg=0x{hex(c.seg_value, 2)}/{hex(c.seg_enable, 2)}</td></tr>
        <tr><td className="plain">peripherals</td><td>UART TX observed so far: {JSON.stringify(sim.uart.slice(0, sim.uart.filter((_, i) => i <= idx).length))}</td></tr>
      </tbody></table>
      <div className="note">Register values shown are the architectural state after this cycle,
      replayed in order from the retire stream — matching the register file's R14
      read-during-write semantics inside the cycle itself.</div>
    </div>
  )
}
const resZero = (r: number) => (r === 0 ? 1 : 0)

// Performance — measured from the simulation events.
export function PerformancePage({ sim }: { sim: SimResult }) {
  const p = sim.perf
  const items = Object.entries(p.per_opcode).map(([k, v]) => ({
    label: `${decode(parseInt(k, 16) << 12).mn} (${k})`, value: v.count,
  }))
  const avgItems = Object.entries(p.per_opcode).map(([k, v]) => ({
    label: `${decode(parseInt(k, 16) << 12).mn} (${k})`, value: v.avg_cycles,
  }))
  return (
    <>
      <div className="panel">
        <h3>Performance — computed from actual simulation events</h3>
        <div className="kpis">
          <div className="card"><div className="k">Total clock cycles</div><div className="v">{p.total_cycles}</div></div>
          <div className="card"><div className="k">Retired instructions</div><div className="v">{p.retired}</div></div>
          <div className="card"><div className="k">Average CPI</div><div className="v">{p.cpi ?? '—'}</div></div>
          <div className="card"><div className="k">I/O stall cycles</div><div className="v">{p.stall_cycles}</div></div>
          <div className="card"><div className="k">Simulated time</div><div className="v small">{p.simulated_ns} ns <span className="dim">(10 ns clock)</span></div></div>
          <div className="card"><div className="k">Wall-clock per run</div><div className="v small">~0.1–1 s <span className="dim">(not architectural)</span></div></div>
        </div>
        <div className="note">Single-cycle core: CPI ≈ 1.0; the only extra cycles are I/O
        waits on SLOW_ECHO (io_ready low) and the single post-HLT frozen cycle.</div>
      </div>
      <div className="row">
        <div className="panel col"><h3>Instruction mix</h3><BarChart items={items} color="#0b7285" /></div>
        <div className="panel col"><h3>Cycles per instruction (by opcode)</h3><BarChart items={avgItems} color="#0ca678" unit=" cyc" /></div>
      </div>
    </>
  )
}
