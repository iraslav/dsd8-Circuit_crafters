// Lightweight dependency-free SVG charts for the dashboard.
import React, { useState } from 'react'

export interface Series { name: string; color: string; points: number[] }

export function LineChart({ series, height = 220, yLabel, xLabel, markers }: {
  series: Series[]; height?: number; yLabel?: string; xLabel?: string
  markers?: { x: number; label: string; color: string }[]
}) {
  const W = 760, H = height, L = 44, R = 12, T = 12, B = 26
  const n = Math.max(...series.map(s => s.points.length), 2)
  let lo = Infinity, hi = -Infinity
  for (const s of series) for (const v of s.points) { if (v < lo) lo = v; if (v > hi) hi = v }
  if (lo === hi) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad
  const X = (i: number) => L + (i / (n - 1)) * (W - L - R)
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const path = (pts: number[]) => pts.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart">
      {[0, 0.25, 0.5, 0.75, 1].map(f => (
        <g key={f}>
          <line x1={L} x2={W - R} y1={T + f * (H - T - B)} y2={T + f * (H - T - B)} className="grid" />
          <text x={L - 5} y={T + f * (H - T - B) + 3} className="tick" textAnchor="end">
            {(hi - f * (hi - lo)).toPrecision(3)}
          </text>
        </g>
      ))}
      {markers?.map((m, i) => (
        <g key={i}>
          <line x1={X(m.x)} x2={X(m.x)} y1={T} y2={H - B} stroke={m.color} strokeDasharray="3 3" />
          <text x={X(m.x) + 3} y={T + 10} className="tick" fill={m.color}>{m.label}</text>
        </g>
      ))}
      {series.map((s, i) => <path key={i} d={path(s.points)} fill="none" stroke={s.color} strokeWidth="1.5" />)}
      {xLabel && <text x={(L + W - R) / 2} y={H - 6} className="tick" textAnchor="middle">{xLabel}</text>}
      {yLabel && <text x={10} y={H / 2} className="tick" textAnchor="middle" transform={`rotate(-90 10 ${H / 2})`}>{yLabel}</text>}
      <g>{series.map((s, i) => (
        <g key={i} transform={`translate(${W - R - 150}, ${T + 4 + i * 15})`}>
          <rect width="10" height="10" fill={s.color} /><text x="14" y="9" className="tick">{s.name}</text>
        </g>
      ))}</g>
    </svg>
  )
}

export interface Lane { name: string; color: string; values: (0 | 1 | number)[]; hex?: boolean }

export function Waveform({ lanes, startLabel }: { lanes: Lane[]; startLabel?: string }) {
  const W = 760, rowH = 26, L = 90
  const H = lanes.length * rowH + 20
  const n = Math.max(...lanes.map(l => l.values.length), 2)
  const step = (W - L - 10) / (n - 1 || 1)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart">
      {lanes.map((lane, li) => {
        const y0 = 12 + li * rowH, hi = rowH - 12
        const vals = lane.values
        const d: string[] = []
        let prev: number | boolean | null = null
        vals.forEach((v, i) => {
          const y = (typeof v === 'boolean' || v === 0 || v === 1) ? (v ? y0 : y0 + hi)
            : y0 + hi - ((Number(v) % 16) / 15) * hi
          const x = L + i * step
          if (prev === null) d.push(`M${x},${y}`)
          else {
            const py = (typeof prev === 'boolean' || prev === 0 || prev === 1) ? (prev ? y0 : y0 + hi)
              : y0 + hi - ((Number(prev) % 16) / 15) * hi
            if (py !== y) d.push(`L${x},${py}`)
            d.push(`L${x},${y}`)
          }
          prev = v
        })
        return (
          <g key={li}>
            <text x={4} y={y0 + hi - 2} className="tick">{lane.name}</text>
            <path d={d.join(' ')} fill="none" stroke={lane.color} strokeWidth="1.4" />
            {vals.map((v, i) => (i % Math.ceil(n / 12) === 0 ? (
              <text key={i} x={L + i * step} y={y0 + hi + 9} className="tick2" textAnchor="middle">
                {lane.hex && typeof v === 'number' && !(v === 0 || v === 1) ? v.toString(16).toUpperCase() : String(Number(v))}
              </text>
            ) : null))}
          </g>
        )
      })}
      {startLabel && <text x={L} y={H - 2} className="tick2">{startLabel}</text>}
    </svg>
  )
}

export function BarChart({ items, color = '#4fd1c5', unit = '' }: {
  items: { label: string; value: number }[]; color?: string; unit?: string
}) {
  const W = 760, H = 30 + items.length * 26, L = 110
  const max = Math.max(...items.map(i => i.value), 1)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart">
      {items.map((it, i) => (
        <g key={i}>
          <text x={L - 8} y={20 + i * 26 + 11} className="tick" textAnchor="end">{it.label}</text>
          <rect x={L} y={20 + i * 26} width={(it.value / max) * (W - L - 90)} height="16" fill={color} rx="2" />
          <text x={L + (it.value / max) * (W - L - 90) + 6} y={20 + i * 26 + 12} className="tick">
            {it.value}{unit}
          </text>
        </g>
      ))}
    </svg>
  )
}

// Interactive grouped digital waveform: one column per recorded clock cycle,
// expandable signal groups, click a column to select that cycle. A value of
// -1 means "not applicable in this cycle" and is drawn as a gap.
export interface WFLane { name: string; desc: string; color: string; values: number[]; hex?: boolean; fmt?: (v: number) => string; bus?: boolean }
export interface WFGroup { title: string; desc?: string; lanes: WFLane[]; open?: boolean }

export function WaveformEx({ groups, cycles, selected, onSelect, label }: {
  groups: WFGroup[]
  cycles: number[]            // absolute cycle number of each column
  selected: number            // index into cycles[] of the selected column
  onSelect: (rel: number) => void
  label?: string
}) {
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const W = 760, rowH = 25, grpH = 18, L = 110
  const n = Math.max(...groups.flatMap(g => g.lanes.map(l => l.values.length)), 1)
  const plotH = groups.reduce((a, g) => a + grpH + (closed[g.title] ? 0 : g.lanes.length * rowH), 0)
  const H = 20 + plotH + 34
  const step = (W - L - 12) / (n || 1)
  const yOf = (v: number, y0: number, hi: number) =>
    (v === 0 || v === 1) ? (v ? y0 : y0 + hi) : y0 + hi - ((v % 16) / 15) * hi
  const tickEvery = Math.max(1, Math.ceil(n / 14))
  const toggle = (t: string) => setClosed(c => ({ ...c, [t]: !c[t] }))
  const valTxt = (lane: WFLane, v: number) =>
    v < 0 ? '—' : lane.fmt ? lane.fmt(v) : lane.hex && !(v === 0 || v === 1) ? v.toString(16).toUpperCase() : String(v)
  let y = 20
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" style={{ userSelect: 'none' }}>
      {label && <text x={L} y={10} className="tick2">{label}</text>}
      {groups.map(g => {
        const gy = y
        y += grpH
        const lanes = closed[g.title] ? [] : g.lanes
        const laneEls = lanes.map((lane, li) => {
          const y0 = gy + grpH + li * rowH
          const hi = rowH - 12
          const d: string[] = []
          const changeIdx: number[] = []
          if (lane.bus) {
            // bus trace: stepped line at a fixed level, ticks at value changes
            const yMid = y0 + Math.floor(hi / 2)
            let pv: number | null = null
            lane.values.forEach((v, i) => {
              const x = L + i * step
              if (v < 0) { pv = null; return }
              if (pv === null) d.push(`M${x},${yMid}`)
              else if (pv !== v) {
                changeIdx.push(i)
                d.push(`L${x},${yMid - 3}`, `L${x},${yMid + 3}`, `L${x},${yMid}`)
              }
              d.push(`L${x},${yMid}`)
              pv = v
            })
          } else {
            let prev: number | null = null
            lane.values.forEach((v, i) => {
              const x = L + i * step
              if (v < 0) { prev = null; return }
              const yy = yOf(v, y0, hi)
              if (prev === null) d.push(`M${x},${yy}`)
              else {
                const py = yOf(prev, y0, hi)
                if (py !== yy) d.push(`L${x},${py}`)
                d.push(`L${x},${yy}`)
              }
              prev = v
            })
          }
          const labelAt = (i: number) => lane.bus
            ? (changeIdx.length > 0 && changeIdx.length <= 16 ? changeIdx.includes(i) : i % tickEvery === 0)
            : i % tickEvery === 0
          return (
            <g key={g.title + li}>
              <text x={4} y={y0 + hi - 2} className="tick">{lane.name}</text>
              <line x1={L} x2={W - 12} y1={y0 + hi} y2={y0 + hi} className="grid" />
              <path d={d.join(' ')} fill="none" stroke={lane.color} strokeWidth="1.4" />
              {lane.values.map((v, i) => (v >= 0 && labelAt(i) ? (
                <text key={i} x={L + i * step} y={y0 - 2} className="tick2" textAnchor="middle">
                  {valTxt(lane, v)}
                </text>
              ) : null))}
            </g>
          )
        })
        y += lanes.length * rowH
        return (
          <g key={g.title}>
            <g style={{ cursor: 'pointer' }} onClick={() => toggle(g.title)}>
              <rect x={4} y={gy - 10} width={W - 16} height={grpH} fill="transparent" />
              <text x={4} y={gy + 2} className="tick" style={{ fontWeight: 700 }}>
                {closed[g.title] ? '▸' : '▾'} {g.title}
              </text>
              {g.desc && <text x={L} y={gy + 2} className="tick2">{g.desc}</text>}
              <text x={W - 14} y={gy + 2} className="tick2" textAnchor="end">{g.lanes.length} signals</text>
            </g>
            {laneEls}
          </g>
        )
      })}
      {/* selected-cycle highlight + clickable columns */}
      {selected >= 0 && selected < n && (
        <rect x={L + selected * step - step / 2} y={20} width={Math.max(step, 2)} height={plotH}
          fill="#0b7285" opacity="0.08" />
      )}
      <text x={4} y={H - 18} className="tick2">cycle</text>
      {cycles.map((cyc, i) => (i % tickEvery === 0 ? (
        <text key={`ax${i}`} x={L + i * step} y={H - 18} className="tick2" textAnchor="middle">{cyc}</text>
      ) : null))}
      {cycles.map((cyc, i) => (
        <rect key={`hit${i}`} x={L + i * step - step / 2} y={20} width={Math.max(step, 2)} height={plotH}
          fill="transparent" style={{ cursor: 'pointer' }}
          onClick={() => onSelect(i)} />
      ))}
    </svg>
  )
}
