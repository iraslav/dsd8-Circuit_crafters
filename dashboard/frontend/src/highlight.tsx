// Shared assembly syntax highlighter (used by the editor and the
// Demonstration Center's assembly preview).
import React from 'react'

const MNEMONICS = new Set(['NOP', 'LDI', 'LD', 'ST', 'ADD', 'SUB', 'AND', 'OR', 'XOR', 'SHL', 'SHR',
  'CMP', 'JMP', 'BEQ', 'BNE', 'BCS', 'BCC', 'BMI', 'BPL', 'BVS', 'BVC', 'IN', 'OUT', 'HLT', 'MOV', 'NOT'])

// one source line -> highlighted spans (React escapes text automatically)
export function highlightLine(line: string): React.ReactNode {
  const ci = line.indexOf(';')
  const code = ci >= 0 ? line.slice(0, ci) : line
  const comment = ci >= 0 ? line.slice(ci) : ''
  const nodes: React.ReactNode[] = []
  const parts = code.split(/([A-Za-z_][A-Za-z0-9_]*:|,|\s+|[A-Za-z_][A-Za-z0-9_]*|0[xX][0-9A-Fa-f]+|\d+)/g)
  const labelRe = /^[A-Za-z_][A-Za-z0-9_]*:$/
  let atStart = true
  parts.forEach((p, i) => {
    if (!p) return
    if (labelRe.test(p)) { nodes.push(<span key={i} className="tok-label">{p}</span>); atStart = false; return }
    if (/^\s+$/.test(p) || p === ',') { nodes.push(<span key={i}>{p}</span>); return }
    const up = p.toUpperCase()
    if (MNEMONICS.has(up) && (atStart || /^\s*$/.test(String(parts[i - 1])))) {
      nodes.push(<span key={i} className="tok-op">{p}</span>); atStart = false; return
    }
    if (/^R\d$/i.test(p)) { nodes.push(<span key={i} className="tok-reg">{p}</span>); atStart = false; return }
    if (/^0[xX][0-9A-Fa-f]+$|^\d+$/.test(p)) { nodes.push(<span key={i} className="tok-num">{p}</span>); atStart = false; return }
    nodes.push(<span key={i}>{p}</span>)
    if (!/^\s*$/.test(p)) atStart = false
  })
  if (comment) nodes.push(<span key="c" className="tok-com">{comment}</span>)
  return nodes
}
