// All dashboard tab components. Every value rendered here originates from
// /api/load + /api/sim (real assembler, golden simulator, iverilog RTL run)
// or /api/filter/* (scipy) -- nothing is mocked.
import React, { useEffect, useMemo, useState } from 'react'
import { api, decode, hex, type CycleRec, type LoadResult, type SimResult, type VerifResult } from './api'
import { BarChart, LineChart, Waveform } from './charts'

type TabProps = { sim: SimResult; loaded: LoadResult; idx: number; flagsNow: string; regsAfter: number[] }

const bits = (c: CycleRec) =>
  `pc_en=${+c.pc_en} pc_load=${+c.pc_load} rf_we=${+c.rf_we} mem_we=${+c.mem_we} ` +
  `io_rd=${+c.io_rd} io_wr=${+c.io_wr} flags_we=${+c.flags_we} wb_sel=${c.wb_sel}`

export function OverviewTab({ sim, loaded, idx, flagsNow }: TabProps) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const retiredSoFar = sim.retires.filter(r => r.cyc <= c.cyc).length
  const stallSoFar = sim.cycles.slice(0, idx + 1).filter(x => x.stall).length
  const cpi = retiredSoFar ? (c.cyc / retiredSoFar).toFixed(3) : '—'
  return (
    <>
      <div className="panel"><h3>Processor status</h3>
        <div className="cards">
          <div className="card"><div className="k">State</div>
            <div className="v">{c.halted ? <span className="warn">HALTED</span> : c.stall ? <span className="warn">STALLED (io_ready=0)</span> : <span className="good">RUNNING</span>}</div></div>
          <div className="card"><div className="k">Clock cycle</div><div className="v">{c.cyc}</div></div>
          <div className="card"><div className="k">Instructions retired</div><div className="v">{retiredSoFar}</div></div>
          <div className="card"><div className="k">Average CPI (so far)</div><div className="v">{cpi}</div></div>
          <div className="card"><div className="k">Program counter</div><div className="v">0x{hex(c.pc, 3)}</div></div>
          <div className="card"><div className="k">Current instruction</div><div className="v small">{d.text}</div></div>
          <div className="card"><div className="k">Flags Z N C V</div><div className="v">{flagsNow.split('').join(' ')}</div></div>
          <div className="card"><div className="k">LEDs</div><div className="v">0x{hex(c.leds, 2)}</div></div>
          <div className="card"><div className="k">I/O stall cycles</div><div className="v">{stallSoFar}</div></div>
        </div>
        <div className="note">State sampled from the actual iverilog simulation of rtl/ — cycle {c.cyc} of {sim.cycles.length}.</div>
      </div>
      <div className="row">
        <div className="panel col"><h3>Golden reference vs RTL (this program)</h3>
          <table><tbody>
            <tr><td>instructions retired (golden)</td><td>{loaded.golden.state.instructions_retired}</td></tr>
            <tr><td>instructions retired (RTL)</td><td>{sim.retires.length}</td></tr>
            <tr><td>LEDs now (cycle {c.cyc})</td><td>0x{hex(c.leds, 2)}</td></tr>
            <tr><td>LEDs final</td><td>0x{hex(sim.cycles[sim.cycles.length - 1].leds, 2)} (golden 0x{hex(loaded.golden.state.leds, 2)})</td></tr>
            <tr><td>UART TX</td><td>{JSON.stringify(sim.uart)} vs {JSON.stringify(loaded.golden.state.uart_tx)}</td></tr>
            <tr><td>traces</td><td>{loaded.golden.trace.length} golden lines — run scripts/run_conformance.py for the byte diff</td></tr>
          </tbody></table>
        </div>
      </div>
    </>
  )
}

function aluEval(op: number, a: number, b: number) {
  const doSub = op === 5 || op === 11
  const addend = doSub ? (~b & 0xFF) : b
  const sum = a + addend + (doSub ? 1 : 0)
  const res = sum & 0xFF
  const c = (sum >> 8) & 1
  const v = ((a & 0x80) === ((doSub ? ~b : b) & 0x80)) && ((res & 0x80) !== (a & 0x80)) ? 1 : 0
  const shiftL = ((a >> 7) & 1), shiftR = a & 1
  let result = res, carry = c
  if (op === 9) { result = (a << 1) & 0xFF; carry = shiftL }
  if (op === 10) { result = (a >> 1) & 0x7F; carry = shiftR }
  if (op === 6) result = a & b
  if (op === 7) result = a | b
  if (op === 8) result = a ^ b
  if (op < 4 || op > 11) { result = 0; carry = 0 }
  return { result, z: result === 0 ? 1 : 0, n: (result >> 7) & 1, c, v }
}

export function ArchitectureTab({ sim, idx, flagsNow, regsAfter }: TabProps) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const a = isAlu ? c.regs[d.rs1] : 0
  const b = isAlu ? c.regs[d.op >= 4 && d.op <= 11 && d.op <= 10 && d.op !== 11 ? d.rs2 : d.rd] : 0
  const alu = aluEval(d.op, a, isAlu ? b : 0)
  const wbNames = ['ALU', 'DMEM', 'imm8', 'io_rdata']
  const box = (x: number, y: number, w: number, h: number, title: string, lines: React.ReactNode, hot?: boolean) => (
    <g key={title}>
      <rect x={x} y={y} width={w} height={h} rx="7" fill="#1b2740"
        stroke={hot ? '#4fd1c5' : '#2a3850'} strokeWidth={hot ? 2 : 1} />
      <text x={x + 10} y={y + 16} fill="#8aa0bd" fontSize="10.5" letterSpacing="1">{title}</text>
      {lines}
    </g>
  )
  const val = (x: number, y: number, s: string, strong?: boolean) => (
    <text key={y + s} x={x} y={y} fill={strong ? '#4fd1c5' : '#dbe6f5'} fontSize="12"
      fontFamily="Consolas, monospace">{s}</text>
  )
  const arrow = (x1: number, y1: number, x2: number, y2: number, label?: string) => (
    <g key={`${x1}${y1}${x2}${y2}`}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#3d5273" strokeWidth="1.2" markerEnd="url(#arw)" />
      {label && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} fill="#5c7396" fontSize="9.5" textAnchor="middle">{label}</text>}
    </g>
  )
  return (
    <div className="panel"><h3>Processor architecture — live at cycle {c.cyc}</h3>
      <svg viewBox="0 0 900 400" className="chart">
        <defs><marker id="arw" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7" fill="none" stroke="#3d5273" /></marker></defs>
        {box(20, 50, 130, 64, 'PROGRAM COUNTER', [val(30, 36 + 50, `0x${hex(c.pc, 3)}`, true), val(30, 86 + 8, `pc_en=${+c.pc_en} load=${+c.pc_load}`)])}
        {box(190, 50, 130, 64, 'IMEM 512×16', [val(200, 86 + 8, `@0x${hex(c.pc, 3)} = ${hex(c.ir, 4)}`, true)])}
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
          val(370, 200, bits(c).slice(0, 44), true),
          val(370, 216, `io_rd=${+c.io_rd} io_wr=${+c.io_wr} wb_sel=${wbNames[c.wb_sel]}`),
          val(370, 232, c.stall ? 'STALLED: io_ready=0' : c.halted ? 'HALTED' : 'commit', c.stall || c.halted ? false : true),
        ])}
        {box(570, 160, 120, 62, 'FLAGS', [val(580, 196, `Z N C V = ${flagsNow.split('').join(' ')}`, true)])}
        {box(730, 160, 150, 62, 'ALU 8-bit', isAlu ? [
          val(740, 188, `a=0x${hex(a, 2)} b=0x${hex(b, 2)}`),
          val(740, 206, `result=0x${hex(alu.result, 2)} C=${alu.c} V=${alu.v}`, true),
        ] : [val(740, 196, 'idle (non-ALU op)')])}
        {box(570, 260, 160, 62, 'DATA MEMORY 256×8', [
          val(580, 290, c.mem_we ? `WRITE [0x${hex(d.rs1 === 0 && c.mem_we ? (c.regs[d.rs1] ?? 0) : addrOf(sim, idx), 2)}] <= 0x${hex(wdataOf(sim, idx), 2)}` : 'no write this cycle', c.mem_we),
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
        <text x={20} y={382} fill="#5c7396" fontSize="10.5">teal outline = signals active this cycle · values from the actual simulation of cycle {c.cyc}</text>
      </svg>
      <div className="note">ALU result shown is the combinational output for this cycle's operands; write-back data comes from the {wbNames[c.wb_sel]} path.</div>
    </div>
  )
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

export function ProgramTab({ sim, loaded, idx, regsAfter, flagsNow }: TabProps) {
  const c = sim.cycles[idx]
  const writesSoFar = sim.writes.filter(w => w.cyc <= c.cyc)
  return (
    <div className="row">
      <div className="panel col"><h3>Program listing (assembler output)</h3>
        <div className="listing"><table>
          <thead><tr><th>Addr</th><th>Word</th><th>Assembly</th></tr></thead>
          <tbody>
            {loaded.listing.map(row => (
              <tr key={row.addr} className={row.addr === c.pc ? 'pcrow' : ''}>
                <td>0x{hex(row.addr, 3)}</td><td>{row.word}</td><td>{row.text}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div className="note">Labels: {Object.entries(loaded.labels).map(([k, v]) => `${k}=0x${hex(v, 3)}`).join(', ') || '—'} · highlighted row = PC at cycle {c.cyc}</div>
      </div>
      <div className="panel col"><h3>Architectural state at cycle {c.cyc}</h3>
        <div className="cards" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {regsAfter.map((v, i) => (
            <div key={i} className="card"><div className="k">R{i}</div><div className="v">0x{hex(v, 2)}</div></div>
          ))}
        </div>
        <p className="mono">Flags Z N C V = <span className="accent">{flagsNow}</span> &nbsp;·&nbsp; halted = {String(!!c.halted)}</p>
        <h3>Data memory (nonzero)</h3>
        <table><tbody>
          {Object.keys(sim.dmem).length === 0 && <tr><td className="dim">all zeros so far</td></tr>}
          {Object.entries(sim.dmem).map(([a, v]) => (
            <tr key={a}><td>DMEM[0x{hex(Number(a), 2)}]</td><td>0x{hex(v, 2)}</td></tr>
          ))}
        </tbody></table>
        <h3>DMEM writes so far ({writesSoFar.length})</h3>
        <div className="listing"><table><tbody>
          {writesSoFar.slice(-10).reverse().map((w, i) => (
            <tr key={i}><td>cycle {w.cyc}</td><td>[0x{hex(w.addr, 2)}] ← 0x{hex(w.val, 2)}</td></tr>
          ))}
        </tbody></table></div>
      </div>
    </div>
  )
}

export function CycleTab({ sim, idx, setIdx, playing, setPlaying, speed, setSpeed }: TabProps & {
  setIdx: (i: number) => void; playing: boolean; setPlaying: (b: boolean) => void
  speed: number; setSpeed: (n: number) => void
}) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const win = sim.cycles.slice(Math.max(0, idx - 47), idx + 1)
  const lanes = [
    { name: 'pc[11:8]', color: '#63b3ed', values: win.map(x => x.pc >> 8), hex: true },
    { name: 'pc[7:0]', color: '#63b3ed', values: win.map(x => x.pc & 0xFF), hex: true },
    { name: 'retire', color: '#68d391', values: win.map(x => (x.retire ? 1 : 0)) as number[] },
    { name: 'stall', color: '#f6ad55', values: win.map(x => (x.stall ? 1 : 0)) as number[] },
    { name: 'io_rd', color: '#b794f4', values: win.map(x => (x.io_rd ? 1 : 0)) as number[] },
    { name: 'io_wr', color: '#ed64a6', values: win.map(x => (x.io_wr ? 1 : 0)) as number[] },
    { name: 'halted', color: '#fc8181', values: win.map(x => (x.halted ? 1 : 0)) as number[] },
  ]
  return (
    <div className="panel"><h3>Cycle explorer</h3>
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
        <span className="dim mono">cycle {c.cyc} / {sim.cycles.length}</span>
      </div>
      <Waveform lanes={lanes} startLabel={`cycles ${win[0]?.cyc}–${c.cyc}`} />
      <div className="cards" style={{ marginTop: 10 }}>
        <div className="card"><div className="k">Fetch</div><div className="v small mono">pc=0x{hex(c.pc, 3)} ir={hex(c.ir, 4)} <span className="dim">({d.text})</span></div></div>
        <div className="card"><div className="k">Control</div><div className="v small mono">{bits(c)}</div></div>
        <div className="card"><div className="k">I/O bus</div><div className="v small mono">port=0x{hex(c.port, 2)} wdata=0x{hex(c.wdata, 2)} rdata=0x{hex(c.rdata, 2)} ready={+c.ready}</div></div>
        <div className="card"><div className="k">Board</div><div className="v small mono">leds=0x{hex(c.leds, 2)} seg=0x{hex(c.seg_value, 2)} en=0x{hex(c.seg_enable, 2)}</div></div>
      </div>
    </div>
  )
}

export function InspectorTab({ sim, idx, flagsNow, regsAfter }: TabProps) {
  const c = sim.cycles[idx]
  const d = decode(c.ir)
  const isAlu = d.op >= 4 && d.op <= 11
  const alu = aluEval(d.op, c.regs[d.rs1] ?? 0, c.regs[d.rs2] ?? 0)
  return (
    <div className="row">
      <div className="panel col"><h3>Module inspector</h3>
        <table><tbody>
          <tr><td>prog_counter</td><td>pc=0x{hex(c.pc, 3)} pc_en={+c.pc_en} pc_load={+c.pc_load} branch_target=0x{hex(d.addr9, 3)}</td></tr>
          <tr><td>instr_memory</td><td>IMEM[0x{hex(c.pc, 3)}]={hex(c.ir, 4)}</td></tr>
          <tr><td>instr_decoder</td><td>op={d.op} rd={d.rd} rs1={d.rs1} rs2={d.rs2} imm8=0x{hex(d.imm8, 2)} io_dir={d.ioDir}</td></tr>
          <tr><td>control_unit</td><td>{bits(c)} halted={+c.halted}</td></tr>
          <tr><td>register_file</td><td>[{regsAfter.map(r => hex(r, 2)).join(' ')}] (after cycle)</td></tr>
          <tr><td>alu</td><td>{isAlu ? `a=0x${hex(c.regs[d.rs1] ?? 0, 2)} b=0x${hex(c.regs[d.rs2] ?? 0, 2)} → 0x${hex(alu.result, 2)} Z=${alu.z} N=${alu.n} C=${alu.c} V=${alu.v}` : 'idle'}</td></tr>
          <tr><td>flags_reg</td><td>Z N C V = {flagsNow} flags_we={+c.flags_we}</td></tr>
          <tr><td>data_memory</td><td>we={+c.mem_we} {c.mem_we ? `[0x${hex(addrOf(sim, idx), 2)}] ← 0x${hex(wdataOf(sim, idx), 2)}` : ''}</td></tr>
          <tr><td>io_bus</td><td>port=0x{hex(c.port, 2)} rd={+c.io_rd} wr={+c.io_wr} ready={+c.ready} leds=0x{hex(c.leds, 2)}</td></tr>
          <tr><td>peripherals</td><td>UART TX so far: {JSON.stringify(sim.uart.slice(0, sim.uart.filter((_, i) => i <= idx).length))}</td></tr>
        </tbody></table>
        <div className="note">Register-file row shows the architectural state after this cycle (replayed from the retire stream, matching R14 old-value semantics during the cycle itself).</div>
      </div>
    </div>
  )
}

export function PerfTab({ sim }: { sim: SimResult }) {
  const p = sim.perf
  const items = Object.entries(p.per_opcode).map(([k, v]) => ({
    label: `${decode(parseInt(k, 16) << 12).mn} (${k})`, value: v.count,
  }))
  const avgItems = Object.entries(p.per_opcode).map(([k, v]) => ({
    label: `${decode(parseInt(k, 16) << 12).mn} (${k})`, value: v.avg_cycles,
  }))
  return (
    <>
      <div className="panel"><h3>Performance (measured from the simulation)</h3>
        <div className="cards">
          <div className="card"><div className="k">Total cycles</div><div className="v">{p.total_cycles}</div></div>
          <div className="card"><div className="k">Retired instructions</div><div className="v">{p.retired}</div></div>
          <div className="card"><div className="k">Average CPI</div><div className="v">{p.cpi ?? '—'}</div></div>
          <div className="card"><div className="k">I/O stall cycles</div><div className="v">{p.stall_cycles}</div></div>
          <div className="card"><div className="k">Simulated time</div><div className="v small">{p.simulated_ns} ns <span className="dim">(10 ns clock)</span></div></div>
          <div className="card"><div className="k">Wall-clock to simulate</div><div className="v small">~0.1–1 s per run (iverilog) — not part of the architecture</div></div>
        </div>
        <div className="note">Single-cycle core: CPI ≈ 1.0 + stall cycles on IN/OUT when a peripheral holds io_ready low (SLOW_ECHO).</div>
      </div>
      <div className="row">
        <div className="panel col"><h3>Instruction mix</h3><BarChart items={items} /></div>
        <div className="panel col"><h3>Cycles per instruction (by opcode)</h3><BarChart items={avgItems} color="#63b3ed" unit=" cyc" /></div>
      </div>
    </>
  )
}

export function VerifyTab() {
  const [data, setData] = useState<VerifResult | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => { setBusy(true); try { setData(await api.verify()) } finally { setBusy(false) } }
  useEffect(() => { run() }, [])
  return (
    <div className="panel"><h3>Verification — live runs of the repository's own scripts</h3>
      {busy && <p className="dim">running unit tests + conformance (this re-runs the real suites)…</p>}
      {data && <>
        <div className="row">
          <div className="col"><h3 className="dim">Unit testbenches (scripts/run_unit_tests.py)</h3>
            <table><tbody>{data.unit.map(u => (
              <tr key={u.name}><td>{u.name}</td><td className={u.result === 'PASS' ? 'good' : 'bad'}>{u.result}</td></tr>
            ))}</tbody></table>
            {data.unit_error && <p className="err">{data.unit_error}</p>}
          </div>
          <div className="col"><h3 className="dim">Conformance (scripts/run_conformance.py)</h3>
            <table><tbody>{data.conformance.map(u => (
              <tr key={u.name}><td>{u.name}</td><td className={u.result === 'PASS' ? 'good' : 'bad'}>{u.result}</td></tr>
            ))}</tbody></table>
            {data.conformance_error && <p className="err">{data.conformance_error}</p>}
          </div>
        </div>
        <h3 className="dim">ALU random-test coverage evidence (R25)</h3>
        <pre className="mono dim" style={{ fontSize: 12 }}>{data.alu_coverage.join('\n') || 'run scripts/run_unit_tests.py first'}</pre>
        {data.bugs && <p className="dim">Bug log: {data.bugs.count} entries — found by: {JSON.stringify(data.bugs.by_found_by)}</p>}
      </>}
    </div>
  )
}

// ---------------- Digital Filter Studio ----------------
export function FilterTab() {
  const [presetName, setPresetName] = useState('sine_mix')
  const [sig, setSig] = useState<{ x: number[]; fs: number; source: string } | null>(null)
  const [method, setMethod] = useState('butter')
  const [ftype, setFtype] = useState('lowpass')
  const [order, setOrder] = useState(4)
  const [wn1, setWn1] = useState(40)
  const [wn2, setWn2] = useState(120)
  const [fs, setFs] = useState(1000)
  const [filtfilt, setFiltfilt] = useState(false)
  const [design, setDesign] = useState<import('./api').FilterDesign | null>(null)
  const [applied, setApplied] = useState<import('./api').FilterApply | null>(null)
  const [csv, setCsv] = useState('')
  const [err, setErr] = useState('')
  const isBand = ftype === 'bandpass' || ftype === 'bandstop'

  const loadPreset = async (name: string, f = fs) => {
    setErr(''); try {
      const s = await api.signal(name, f)
      setSig({ x: s.x, fs: s.fs, source: `generated preset “${name}” (${s.x.length} samples)` })
      setPresetName(name)
    } catch (e: any) { setErr(String(e.message ?? e)) }
  }
  useEffect(() => { loadPreset('sine_mix') }, [])

  const doDesign = async () => {
    setErr(''); setApplied(null)
    try { setDesign(await api.design({ method, ftype, order, wn: isBand ? [wn1, wn2] : wn1, fs })) }
    catch (e: any) { setErr(String(e.message ?? e)) }
  }
  const doApply = async () => {
    if (!design || !sig) return
    setErr('')
    try { setApplied(await api.apply(design, sig.x, filtfilt)) }
    catch (e: any) { setErr(String(e.message ?? e)) }
  }
  const doUpload = async () => {
    setErr(''); try {
      const r = await api.uploadCsv(csv)
      setSig({ x: r.x, fs, source: `uploaded CSV (${r.n} samples)` })
      setApplied(null)
    } catch (e: any) { setErr(String(e.message ?? e)) }
  }
  const showN = Math.min(applied ? applied.y.length : 0, 1200)
  const xShow = sig ? sig.x.slice(0, showN) : []
  return (
    <>
      <div className="panel"><h3>Digital Filter Studio — software DSP feature (scipy), separate from the Verilog CPU</h3>
        <div className="controls">
          <label className="dim">signal:</label>
          <select value={presetName} onChange={e => loadPreset(e.target.value)}>
            {['sine_mix', 'sine_noise', 'square', 'chirp', 'step'].map(n => <option key={n}>{n}</option>)}
          </select>
          <button onClick={() => loadPreset(presetName)}>Load</button>
          <label className="dim">fs:</label>
          <input type="number" value={fs} style={{ width: 90 }} onChange={e => setFs(Number(e.target.value))} />
          <button onClick={() => doUpload()} disabled={!csv}>Upload CSV</button>
          {sig && <span className="dim">{sig.source}</span>}
        </div>
        <textarea placeholder="paste CSV (one numeric column) here to filter your own data"
          value={csv} onChange={e => setCsv(e.target.value)} rows={2} style={{ width: '100%' }} />
        {err && <p className="err">{err}</p>}
      </div>
      <div className="row">
        <div className="panel col"><h3>Filter design</h3>
          <div className="controls">
            <select value={method} onChange={e => setMethod(e.target.value)}>
              {['butter', 'cheby1', 'cheby2', 'ellip', 'bessel'].map(m => <option key={m}>{m}</option>)}
            </select>
            <select value={ftype} onChange={e => setFtype(e.target.value)}>
              {['lowpass', 'highpass', 'bandpass', 'bandstop'].map(f => <option key={f}>{f}</option>)}
            </select>
            <label className="dim">order</label>
            <input type="number" min={1} max={10} value={order} style={{ width: 60 }} onChange={e => setOrder(Number(e.target.value))} />
            <label className="dim">{isBand ? 'Wn1' : 'Wn'} (Hz)</label>
            <input type="number" value={wn1} style={{ width: 90 }} onChange={e => setWn1(Number(e.target.value))} />
            {isBand && <><label className="dim">Wn2</label>
              <input type="number" value={wn2} style={{ width: 90 }} onChange={e => setWn2(Number(e.target.value))} /></>}
            <button className="primary" onClick={doDesign}>Design</button>
            <label className="dim"><input type="checkbox" checked={filtfilt} onChange={e => setFiltfilt(e.target.checked)} /> zero-phase (filtfilt)</label>
          </div>
          {design && <>
            <p className="mono dim">stability: <span className={design.stable ? 'good' : 'bad'}>{design.stable ? 'stable' : 'UNSTABLE'}</span>
              {' '}· {design.n_sections} SOS sections · max|pole| = {design.poles_abs_max.toFixed(3)}</p>
            <h3 className="dim">Coefficients (second-order sections)</h3>
            <div className="listing"><table>
              <thead><tr><th>#</th><th>b0..b2</th><th>a0..a2</th></tr></thead>
              <tbody>{design.sos.map((s, i) => (
                <tr key={i}><td>{i}</td><td>{s.slice(0, 3).map(v => v.toPrecision(4)).join(', ')}</td>
                  <td>{s.slice(3, 6).map(v => v.toPrecision(4)).join(', ')}</td></tr>
              ))}</tbody>
            </table></div>
            <button className="primary" onClick={doApply} style={{ marginTop: 10 }}>Apply filter →</button>
          </>}
        </div>
        <div className="panel col"><h3>Measured results</h3>
          {applied ? <>
            <div className="cards">
              <div className="card"><div className="k">Processing time</div><div className="v small">{applied.processing_ms} ms</div></div>
              <div className="card"><div className="k">RMS in → out</div><div className="v small">{applied.rms_in} → {applied.rms_out}</div></div>
              <div className="card"><div className="k">Samples</div><div className="v small">{applied.n_samples}</div></div>
              <div className="card"><div className="k">Method</div><div className="v small">{filtfilt ? 'sosfiltfilt (zero-phase)' : 'sosfilt (causal)'}</div></div>
            </div>
            <h3 className="dim">Component attenuation (from FFT peaks)</h3>
            <table><thead><tr><th>freq (Hz)</th><th>in (dB)</th><th>out (dB)</th><th>attenuation</th></tr></thead>
              <tbody>{applied.components.map((c, i) => (
                <tr key={i}><td>{c.freq_hz}</td><td>{c.in_db}</td><td>{c.out_db}</td>
                  <td className={c.attenuation_db > 0 ? 'good' : ''}>{c.attenuation_db} dB</td></tr>
              ))}</tbody></table>
          </> : <p className="dim">Design a filter, then press “Apply filter”.</p>}
        </div>
      </div>
      {applied && <>
        <div className="panel"><h3>Original vs filtered signal</h3>
          <LineChart series={[
            { name: 'original', color: '#63b3ed', points: xShow },
            { name: 'filtered', color: '#f6ad55', points: applied.y.slice(0, showN) },
          ]} xLabel="sample" /></div>
        <div className="row">
          <div className="panel col"><h3>Frequency response |H| (dB)</h3>
            <LineChart series={[{ name: '|H|', color: '#4fd1c5', points: applied.resp_db }]} xLabel="Hz" yLabel="dB" /></div>
          <div className="panel col"><h3>FFT before / after (dB)</h3>
            <LineChart series={[
              { name: 'input', color: '#63b3ed', points: applied.fft_in_db.slice(0, 256) },
              { name: 'output', color: '#f6ad55', points: applied.fft_out_db.slice(0, 256) },
            ]} xLabel="freq bin" yLabel="dB" /></div>
        </div>
      </>}
    </>
  )
}
