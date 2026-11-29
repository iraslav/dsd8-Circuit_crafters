// Shared types + API client for the DSD-8 Processor — Circuit Crafters dashboard.
// Every processor value the UI shows arrives from these endpoints, which serve
// data produced by the real assembler, the golden simulator, and iverilog
// simulation of the actual RTL.

export interface ListingRow { addr: number; word: string; text: string }
export interface AsmError { line: number; message: string }
export interface AssembleResult {
  ok: boolean
  listing: ListingRow[]
  labels: Record<string, number>
  n_words: number
  errors: AsmError[]
}
export interface GoldenState {
  registers: number[]
  flags: { Z: number; N: number; C: number; V: number }
  halted: boolean
  instructions_retired: number
  leds: number
  seg_value: number
  seg_enable: number
  uart_tx: number[]
  dmem_nonzero: Record<string, number>
  hit_instruction_limit: boolean
}
export interface LoadResult {
  listing: ListingRow[]
  labels: Record<string, number>
  n_words: number
  golden: { state: GoldenState; trace: string[] }
}
export interface CycleRec {
  cyc: number; pc: number; ir: number
  retire: boolean; halted: boolean; stall: boolean
  pc_en: boolean; pc_load: boolean; rf_we: boolean; mem_we: boolean
  io_rd: boolean; io_wr: boolean
  port: number; wdata: number; rdata: number; ready: boolean
  flags_we: boolean; wb_sel: number
  leds: number; seg_value: number; seg_enable: number
  regs: number[]
  fsm: 'run' | 'wait' | 'halt'
  alu_active: boolean
  alu_a: number; alu_b: number; alu_res: number
  alu_z: boolean; alu_n: boolean; alu_c: boolean; alu_v: boolean
  mem_rdata: number; wb_data: number
  mem_addr: number; mem_wdata: number; rf_we_q: boolean
}
export interface RetireRec {
  cyc: number; pc: number; ir: number
  rf_we: boolean; rf_addr: number; rf_data: number
  mem_we: boolean; mem_addr: number; mem_data: number
  flags: string
  regs_after: number[]
  latency: number
}
export interface Perf {
  total_cycles: number; retired: number; cpi: number | null
  stall_cycles: number; simulated_ns: number
  per_opcode: Record<string, { count: number; avg_cycles: number }>
}
export interface SimResult {
  cycles: CycleRec[]
  retires: RetireRec[]
  writes: { cyc: number; addr: number; val: number }[]
  uart: number[]
  dmem: Record<string, number>
  final: { regs: number[]; flags: string; cycles: number; halted: boolean } | null
  perf: Perf
}
export interface StudentRow {
  id: string; purpose: string; expected: string; actual: string; status: string
}
export interface VerifResult {
  unit: { name: string; result: string }[]
  conformance: { name: string; result: string }[]
  alu_coverage: string[]
  bugs: { count: number; by_found_by: Record<string, number> } | null
  lint?: { name: string; result: string; detail?: string }[]
  student?: StudentRow[]
  unit_error?: string
  conformance_error?: string
  lint_error?: string
}
export interface FilterDesign {
  method: string; ftype: string; order: number; wn_hz: number[]; fs: number
  sos: number[][]; b: number[]; a: number[]
  stable: boolean; poles_abs_max: number; n_sections: number
}
export interface FilterApply {
  y: number[]
  fft_freqs: number[]; fft_in_db: number[]; fft_out_db: number[]
  resp_freqs: number[]; resp_db: number[]
  components: { freq_hz: number; in_db: number; out_db: number; attenuation_db: number }[]
  rms_in: number; rms_out: number; processing_ms: number
  filtfilt: boolean; n_samples: number
}
export interface Signal { name: string; fs: number; x: number[]; t: number[]; components_hz: number[] }
export interface LibraryEntry {
  id: string; file: string; title: string; category: string
  difficulty: string; explanation: string; expected: string
  expected_leds?: string; expected_uart?: number[]; source: string
}
export interface LibraryCatalog { beginner: LibraryEntry[]; advanced: LibraryEntry[] }

async function post<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? r.statusText)
  return r.json()
}

export const api = {
  health: (): Promise<{ ok: boolean }> => fetch('/api/health').then(r => r.json()),
  programs: (): Promise<{ name: string; tag: string }[]> => fetch('/api/programs').then(r => r.json()),
  library: (): Promise<LibraryCatalog> => fetch('/api/library').then(r => r.json()),
  assemble: (source: string): Promise<AssembleResult> => post('/api/assemble', { source }),
  load: (name?: string, source?: string): Promise<LoadResult> => post('/api/load', { name, source }),
  sim: (cycles: number): Promise<SimResult> => post('/api/sim', { cycles }),
  verify: (): Promise<VerifResult> => post('/api/verify/run'),
  presets: (): Promise<Signal[]> => fetch('/api/filter/presets').then(r => r.json()),
  signal: (name: string, fs = 1000): Promise<Signal> => fetch(`/api/filter/signal/${name}?fs=${fs}`).then(r => r.json()),
  design: (b: { method: string; ftype: string; order: number; wn: number | number[]; fs: number }): Promise<FilterDesign> => post('/api/filter/design', b),
  apply: (design: FilterDesign, x: number[], filtfilt: boolean): Promise<FilterApply> => post('/api/filter/apply', { design, x, filtfilt }),
  uploadCsv: (text: string): Promise<{ x: number[]; n: number }> => post('/api/filter/upload', { text }),
}

// ---- ISA decode (mirror of Appendix A) ----
const MN = ['NOP', 'LDI', 'LD', 'ST', 'ADD', 'SUB', 'AND', 'OR', 'XOR', 'SHL', 'SHR', 'CMP', 'JMP', 'Bcc', 'IO', 'HLT']
const CC = ['BEQ', 'BNE', 'BCS', 'BCC', 'BMI', 'BPL', 'BVS', 'BVC']

export function decode(ir: number) {
  const op = (ir >> 12) & 0xF
  const rd = (ir >> 9) & 7, rs1 = (ir >> 6) & 7, rs2 = (ir >> 3) & 7
  const imm8 = ir & 0xFF, addr9 = ir & 0x1FF
  const cond = rd, port = ir & 0xFF, ioDir = (ir >> 8) & 1
  let text = MN[op]
  if (op === 1) text = `LDI R${rd},0x${imm8.toString(16).toUpperCase().padStart(2, '0')}`
  else if (op === 2) text = `LD R${rd},[R${rs1}]`
  else if (op === 3) text = `ST [R${rs1}],R${rd}`
  else if (op >= 4 && op <= 8) text = `${MN[op]} R${rd},R${rs1},R${rs2}`
  else if (op === 9 || op === 10) text = `${MN[op]} R${rd},R${rs1}`
  else if (op === 11) text = `CMP R${rs1},R${rs2}`
  else if (op === 12) text = `JMP 0x${addr9.toString(16).padStart(3, '0')}`
  else if (op === 13) text = `${CC[cond]} 0x${addr9.toString(16).padStart(3, '0')}`
  else if (op === 14) text = ioDir ? `OUT 0x${port.toString(16).padStart(2, '0')},R${rd}` : `IN R${rd},0x${port.toString(16).padStart(2, '0')}`
  return { op, mn: MN[op], text, rd, rs1, rs2, imm8, addr9, cond, port, ioDir }
}

export const hex = (v: number, w: number) => v.toString(16).toUpperCase().padStart(w, '0')
export const TEAM = 'Circuit Crafters'

// Architectural register file / flags AFTER a given cycle, replayed from the
// retire trace (one shared definition so every page agrees).
export function archStateAt(sim: SimResult, cyc: number) {
  let flags = '0000'
  let regs = [0, 0, 0, 0, 0, 0, 0, 0]
  for (const r of sim.retires) {
    if (r.cyc > cyc) break
    flags = r.flags
    if (r.rf_we) regs = r.regs_after
  }
  return { flags, regs }
}
