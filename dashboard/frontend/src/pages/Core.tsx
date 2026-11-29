import React, { useMemo, useState } from 'react'
import { archStateAt, decode, hex, type SimResult } from '../api'
import { BarChart } from '../charts'
import { CycleToolbar, type CycleNav } from '../CycleToolbar'

type Props = { sim: SimResult; nav: CycleNav }

// per-component detail text for the clickable architecture diagram
function moduleDetail(sim: SimResult, idx: number, flagsNow: string, regsAfter: number[], id: string): { name: string; desc: string; rows: [string, string][] } {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  switch (id) {
    case 'pc': return { name: 'prog_counter', desc: 'Holds the 9-bit program counter: increments on every committed cycle, loads branch_addr on a taken branch, freezes when pc_en is low (HLT or an I/O wait).', rows: [
      ['pc', `0x${hex(c.pc, 3)}`], ['pc_en / pc_load', `${+c.pc_en} / ${+c.pc_load}`],
      ['branch target', `0x${hex(d.addr9, 3)}`], ['wraps at', '0x1FF → 0x000 (9-bit)'],
      ['inputs', 'pc_en, pc_load (control_unit) · branch_addr (decoder imm9)'],
      ['outputs', 'imem_addr — the 9-bit address every fetch uses'],
      ['communicates with', 'instr_memory (address) · control_unit (increment/load enables)']] }
    case 'imem': return { name: 'instr_memory', desc: '512×16 read-only memory loaded from a hex image; returns the instruction word combinationally during the fetch.', rows: [
      ['IMEM[pc]', hex(c.ir, 4)], ['size', '512 × 16, $readmemh'], ['read', 'combinational (R4)'],
      ['inputs', 'address (from prog_counter)'],
      ['outputs', 'instruction word ir (16-bit), same cycle — combinational'],
      ['communicates with', 'prog_counter (address in) · instr_decoder (word out)']] }
    case 'decoder': return { name: 'instr_decoder', desc: 'Purely combinational field extraction: slices opcode, rd, rs1, rs2, imm8, addr9, cond, port and io_dir unconditionally — overlaps included, never inspecting the opcode.', rows: [
      ['decoded', d.text], ['rd / rs1 / rs2', `${d.rd} / ${d.rs1} / ${d.rs2}`],
      ['imm8 / port', `0x${hex(d.imm8, 2)}`], ['addr9 / cond', `0x${hex(d.addr9, 3)} / ${d.cond}`],
      ['io_dir (IN=0)', String(d.ioDir)],
      ['inputs', 'ir — the raw 16-bit instruction word'],
      ['outputs', 'control word + register, immediate, port and branch fields'],
      ['communicates with', 'control_unit · register_file (field selects) · alu · io_bus · prog_counter (branch target)']] }
    case 'rf': return { name: 'register_file', desc: 'Eight 8-bit registers with two combinational read ports and one synchronous write port. Reading and writing the same register in one cycle returns the OLD value (R14).', rows: [
      ['R0–R7', regsAfter.map((r: number) => hex(r, 2)).join(' ')],
      ['read port 1', `R${d.rs1} (R18)`], ['read port 2', isAlu ? `R${d.rs2}` : `R${d.rd} (data)`],
      ['write', c.rf_we ? `R${d.rd} ← 0x${hex(wbNow(sim, idx), 2)}` : 'none this cycle'],
      ['inputs', 'rs1 / rs2 select, rd + write-back data, rf_we'],
      ['outputs', 'two combinational read operands; one synchronous write port'],
      ['communicates with', 'instr_decoder (selects) · alu & data_memory (operands/data) · control_unit (rf_we)']] }
    case 'ctrl': return { name: 'control_unit', desc: 'Single-cycle control: decodes the opcode into the §6.2 control word, computes branch decisions from cond and the current flags, and stretches IN/OUT while io_ready is low — nothing else in the machine moves during a wait.', rows: [
      ['pc_en / pc_load', `${+c.pc_en} / ${+c.pc_load}`], ['rf_we / mem_we', `${+c.rf_we} / ${+c.mem_we}`],
      ['io_rd / io_wr', `${+c.io_rd} / ${+c.io_wr}`], ['flags_we / wb_sel', `${+c.flags_we} / ${c.wb_sel}`],
      ['state', c.halted ? 'HALTED' : c.stall ? 'stalled (io_ready=0)' : 'running'],
      ['retire', String(+c.retire)],
      ['inputs', 'opcode (decoder) · cond + flags · io_ready (io_bus)'],
      ['outputs', 'the full control word: pc_en, pc_load, rf_we, mem_we, io_rd, io_wr, flags_we, wb_sel'],
      ['communicates with', 'every datapath module — it alone decides what moves each cycle']] }
    case 'flags': return { name: 'flags_reg', desc: 'The architectural Z, N, C, V registers. Updated only by the eight ALU opcodes (ADD SUB AND OR XOR SHL SHR CMP); every other instruction — including loads and branches — leaves them untouched.', rows: [
      ['Z N C V', flagsNow.split('').join(' ')], ['flags_we', String(+c.flags_we)],
      ['updates on', 'ADD SUB AND OR XOR SHL SHR CMP only'],
      ['inputs', 'ALU flag outputs + flags_we'],
      ['outputs', 'Z N C V — the condition inputs for every branch'],
      ['communicates with', 'alu (flag values in) · control_unit (branch decisions out)']] }
    case 'alu': return { name: 'alu', desc: 'Purely combinational, one shared 9-bit adder for ADD and SUB/CMP (a + ~b + 1), logical shifts with carry, C=1 meaning no borrow after subtraction.', rows: isAlu ? [
      ['operation', d.mn], ['a / b', `0x${hex(c.alu_a, 2)} / 0x${hex(c.alu_b, 2)}`],
      ['result', `0x${hex(c.alu_res, 2)}`], ['C / V', `${+c.alu_c} / ${+c.alu_v}`],
      ['adder', 'single shared 9-bit adder (R15)'],
      ['inputs', 'a, b (register operands) · operation select (opcode)'],
      ['outputs', '8-bit result + Z / N / C / V flag values'],
      ['communicates with', 'register_file (operands in, result out) · flags_reg · control_unit'] ] : [['state', 'idle (non-ALU instruction)'], ['note', 'only ADD SUB AND OR XOR SHL SHR CMP drive the ALU (R19)']] }
    case 'dmem': return { name: 'data_memory', desc: '256×8 read/write memory with combinational read and synchronous write, zero-filled at time 0 so never-written locations read 0x00 (R16).', rows: [
      ['write this cycle', c.mem_we ? `[0x${hex(addrOf(sim, idx), 2)}] ← 0x${hex(wdataOf(sim, idx), 2)}` : 'none'],
      ['initial state', '256 bytes zero-filled (R16)'], ['read', 'combinational'],
      ['inputs', 'address (register operand) · write data · mem_we'],
      ['outputs', 'read data (combinational, same cycle)'],
      ['communicates with', 'register_file (address/data) · control_unit (mem_we)']] }
    case 'iobus': return { name: 'io_bus', desc: 'Decodes ports 0x00–0x1F on-board (switches, buttons, LEDs, 7-segment) and forwards everything from 0x20 up to the reference peripherals, gating io_ready. No port can stall the CPU forever.', rows: [
      ['port', `0x${hex(c.port, 2)}`], ['io_rd / io_wr', `${+c.io_rd} / ${+c.io_wr}`],
      ['io_ready', String(+c.ready)], ['leds / seg', `0x${hex(c.leds, 2)} · 0x${hex(c.seg_value, 2)}/${hex(c.seg_enable, 2)}`],
      ['inputs', 'port address · write data · io_rd / io_wr strobes (control_unit)'],
      ['outputs', 'read data + io_ready handshake'],
      ['communicates with', 'on-board peripherals (switches, LEDs, 7-seg) · UART / timer / SLOW_ECHO via the reference bus']] }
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
export function ArchitecturePage({ sim, nav }: Props) {
  const { idx, setIdx, playing, setPlaying, speed, setSpeed, mode, setMode } = nav
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const running = !c.halted
  const act: Record<string, boolean> = running ? {
    pc: c.pc_en, imem: true, decoder: true,
    rf: c.rf_we_q, ctrl: true, flags: c.flags_we,
    alu: isAlu, dmem: c.mem_we, iobus: c.io_rd || c.io_wr,
    periph: c.io_rd || c.io_wr, wb: c.rf_we_q,
  } : {}
  const [sel, setSel] = useState<string | null>(null)
  const { flags: flagsNow, regs: regsAfter } = useMemo(() => archStateAt(sim, c.cyc), [sim, c.cyc])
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
      <path d={dAttr} fill="none" className={active ? 'flow' : undefined}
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
              <tr key="active"><td className="plain" style={{ width: 220 }}>active this cycle</td>
                <td style={{ fontWeight: 600 }}>{act[sel!] ? 'YES — driving state or the bus in this cycle' : 'no — idle in this cycle'}</td></tr>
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

// module explorer catalog — the nine RTL modules of §5, each with a one-line
// role; clicking a card opens the detailed inspector below
const MODULES: { id: string; title: string; one: string }[] = [
  { id: 'pc', title: 'Program Counter', one: '9-bit address of the instruction being fetched' },
  { id: 'imem', title: 'Instruction Memory', one: '512 × 16 program ROM ($readmemh image)' },
  { id: 'decoder', title: 'Instruction Decoder', one: 'combinational field extraction from ir' },
  { id: 'rf', title: 'Register File', one: 'eight 8-bit registers · 2 read + 1 write port' },
  { id: 'alu', title: 'ALU', one: 'ADD SUB AND OR XOR SHL SHR CMP · 8-bit' },
  { id: 'flags', title: 'Flags Register', one: 'Z N C V condition codes' },
  { id: 'ctrl', title: 'Control Unit', one: 'control word · branch decision · I/O wait' },
  { id: 'dmem', title: 'Data Memory', one: '256 × 8 RAM, zero-filled at time 0' },
  { id: 'iobus', title: 'I/O Bus', one: 'port decode · io_ready handshake' },
]

// Components — an interactive module explorer: one card per RTL module with
// its key value in the selected cycle; clicking opens the detailed inspector
// (what/why/inputs/outputs/communicates-with — the same data the Architecture
// diagram shows when clicking a block).
export function ComponentsPage({ sim, nav }: Props) {
  const { idx, setIdx, playing, setPlaying, speed, setSpeed, mode, setMode } = nav
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const [sel, setSel] = useState<string | null>(null)
  const { flags: flagsNow, regs: regsAfter } = useMemo(() => archStateAt(sim, c.cyc), [sim, c.cyc])
  const act: Record<string, boolean> = !c.halted ? {
    pc: c.pc_en, imem: true, decoder: true, rf: c.rf_we_q, ctrl: true,
    flags: c.flags_we, alu: isAlu, dmem: c.mem_we, iobus: c.io_rd || c.io_wr,
  } : {}
  const val = (id: string): string => {
    switch (id) {
      case 'pc': return `0x${hex(c.pc, 3)}`
      case 'imem': return hex(c.ir, 4)
      case 'decoder': return d.mn
      case 'rf': return c.rf_we_q ? `→ R${d.rd}` : 'idle'
      case 'alu': return isAlu ? `0x${hex(c.alu_res, 2)}` : 'idle'
      case 'flags': return flagsNow
      case 'ctrl': return c.halted ? 'HALTED' : c.stall ? 'WAIT' : 'RUN'
      case 'dmem': return c.mem_we ? 'write' : 'idle'
      case 'iobus': return `port ${hex(c.port, 2)}`
      default: return ''
    }
  }
  const detail = sel ? moduleDetail(sim, idx, flagsNow, regsAfter, sel) : null
  return (
    <>
      <div className="panel">
        <h3>Components</h3>
        <CycleToolbar idx={idx} total={sim.cycles.length} setIdx={setIdx}
          playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed}
          mode={mode} setMode={setMode}
          fsm={c.fsm} instr={d.text} pc={c.pc} retireCycs={sim.retires.map(r => r.cyc)} />
        <h3 style={{ marginTop: 10 }}>Modules — cycle {c.cyc} · click a module to inspect it</h3>
      <p className="dim" style={{ margin: '0 0 10px', fontSize: 13 }}>
        The nine RTL modules of the DSD-8. Every value comes from the same simulation run as the
        Architecture and Execution pages; the large value on each card is that module's key
        signal in the selected cycle.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        {MODULES.map(m => (
          <div key={m.id} onClick={() => setSel(m.id)} style={{
            border: sel === m.id ? '2px solid #0b7285' : '1px solid var(--line)', borderRadius: 8,
            padding: '10px 12px', cursor: 'pointer', background: sel === m.id ? 'var(--accent-soft)' : '#fff',
          }}>
            <div style={{ fontSize: 12, color: 'var(--dim)' }}>{m.title}</div>
            <div className="mono" style={{ fontSize: 14, fontWeight: 600, margin: '2px 0' }}>{val(m.id)}</div>
            <div style={{ fontSize: 11.5, color: 'var(--dim)' }}>{m.one}</div>
          </div>
        ))}
      </div>
      {detail ? (
        <div style={{ marginTop: 12 }}>
          <h3>{detail.name}</h3>
          <p className="dim" style={{ margin: '0 0 8px', fontSize: 13 }}>{detail.desc}</p>
          <table><tbody>
            <tr key="active"><td className="plain" style={{ width: 220 }}>active this cycle</td>
              <td style={{ fontWeight: 600 }}>{act[sel!] ? 'YES — driving state or the bus in this cycle' : 'no — idle in this cycle'}</td></tr>
            {detail.rows.map(([k, v]) => <tr key={k}><td className="plain" style={{ width: 220 }}>{k}</td><td>{v}</td></tr>)}
          </tbody></table>
          <p className="note">Rows showing registers, addresses and signal values are <b>live
          simulation data</b> sampled from cycle {c.cyc} of the real run; the inputs / outputs /
          communicates-with rows are static module documentation.</p>
        </div>
      ) : (
        <p className="note">Select a module above to see what it does, why it is needed, its
        inputs and outputs, what it is doing in cycle {c.cyc}, and which modules it talks to.
        The <b>Architecture</b> page shows the same modules wired together as a block diagram.</p>
      )}
    </div>
    </>
  )
}

// Performance — measured numbers from the actual run, two charts and one table.
export function PerformancePage({ sim }: { sim: SimResult }) {
  const p = sim.perf
  const items = Object.entries(p.per_opcode).map(([k, v]) => ({
    label: `${decode(parseInt(k, 16) << 12).mn} (${k})`, value: v.count,
  }))
  const cpiItems = Object.entries(p.per_opcode).map(([k, v]) => ({
    label: `${decode(parseInt(k, 16) << 12).mn} (${k})`, value: v.avg_cycles,
  }))
  const postHlt = sim.final?.halted ? 1 : 0
  const breakdown = [
    { label: 'instruction commits', value: Math.max(0, p.total_cycles - p.stall_cycles - postHlt) },
    { label: 'I/O wait cycles', value: p.stall_cycles },
    { label: 'post-HLT cycle', value: postHlt },
  ]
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
          <div className="card"><div className="k">Memory writes (ST)</div><div className="v small">{sim.writes.length}</div></div>
          <div className="card"><div className="k">I/O operations</div><div className="v small">{sim.cycles.filter(x => x.io_rd || x.io_wr).length}</div></div>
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
        <div className="panel col"><h3>Instruction mix</h3><BarChart items={items} color="#0b7285" />
          <p className="note">How many times each executed instruction type retired in this run.</p></div>
        <div className="panel col"><h3>Average cycles per instruction</h3><BarChart items={cpiItems} color="#e8590c" unit=" cy" />
          <p className="note">Measured latency per opcode. Values of 1 confirm the single-cycle
          core; anything above 1 is an I/O wait stretch on IN/OUT.</p></div>
      </div>
      <div className="row">
        <div className="panel col"><h3>Execution cycle breakdown</h3><BarChart items={breakdown} color="#0ca678" unit=" cy" />
          <p className="note">Where the {p.total_cycles} cycles went — productive commits, I/O
          waits and the single post-HLT observation cycle, matching the measurement convention
          above.</p></div>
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
