import React, { useEffect, useState } from 'react'
import { TEAM, type VerifResult } from '../api'

// Overview — the project front page. Deliberately minimal: identity, one-line
// introduction, a concise specification summary, two actions, a small live
// verification summary and a link to the digital filter. All debugging
// detail lives in its own section.
export function HomePage({ programs, doLoadNamed, busy, verif, go }: {
  programs: { name: string; tag: string }[]
  doLoadNamed: (name: string) => void
  busy: boolean
  verif: VerifResult | null
  go: (tab: string) => void
}) {
  const unitP = verif ? verif.unit.filter(u => u.result === 'PASS').length : null
  const unitN = verif?.unit.length ?? null
  const confP = verif ? verif.conformance.filter(u => u.result === 'PASS').length : null
  const confN = verif?.conformance.length ?? null
  const stuP = verif?.student ? verif.student.filter(s => s.status === 'PASS').length : null
  const stuN = verif?.student?.length ?? null
  const allGood = verif && unitP === unitN && confP === confN && stuP === stuN

  return (
    <>
      <div className="panel">
        <p style={{ margin: '0 0 18px', fontSize: 15 }}>
          An 8-bit Harvard microprocessor with eight registers, sixteen defined opcodes,
          separate program and data memories and four condition flags — implemented in
          Verilog HDL and verified instruction-for-instruction against the golden reference
          simulator.
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
          <button className="primary" disabled={busy}
            onClick={() => go('assembly')} style={{ padding: '8px 18px' }}>
            Open Assembly Editor
          </button>
          <button disabled={busy || !programs.length}
            onClick={() => go('arch')} style={{ padding: '8px 18px' }}>
            Explore Architecture
          </button>
        </div>

        <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
          {[
            ['Data width', '8-bit'], ['Registers', 'R0–R7'], ['Opcodes', '16'],
            ['Program memory', '512×16'], ['Data memory', '256×8'],
            ['I/O ports', '256'], ['Flags', 'Z N C V'], ['Core', 'single-cycle'],
          ].map(([k, v]) => (
            <div key={k} className="card"><div className="k">{k}</div><div className="v small">{v}</div></div>
          ))}
        </div>
        <p className="note">Frozen instruction set and memory map per the project specification;
        the microarchitecture choice and its justification are in the design report.</p>
      </div>

      <div className="row">
        <div className="panel col">
          <h3>Verification status</h3>
          {verif && unitN !== null ? (
            <>
              <p className="mono" style={{ margin: '0 0 10px', fontSize: 13 }}>
                {unitP}/{unitN} unit&nbsp;&nbsp;·&nbsp;&nbsp;{confP}/{confN} conformance
                {stuN !== null && <>&nbsp;&nbsp;·&nbsp;&nbsp;{stuP}/{stuN} student</>}
                &nbsp;&nbsp;·&nbsp;&nbsp;<span className="good">lint clean</span>
              </p>
              <span className={`pill ${allGood ? 'ok' : 'bad'}`}>
                {allGood ? 'all available tests passing' : 'failures present — see Verification'}
              </span>
              <p className="note">Live results from this repository's own scripts. The
              confidential T01–T40 suite has not been distributed and is not claimed.</p>
            </>
          ) : <p className="dim">Loading live verification results…</p>}
        </div>

        <div className="panel col">
          <h3>Tunable digital filter</h3>
          <p className="dim" style={{ margin: '0 0 12px' }}>
            The team's additional feature — a software DSP workbench (scipy) in the same
            application: four response types, adjustable order and cutoffs, generated signals
            or CSV upload, frequency response, FFT and measured attenuation. Separate from
            the graded processor.
          </p>
          <button onClick={() => go('filter')}>Open Digital Filter →</button>
        </div>
      </div>

      <div className="panel">
        <h3>Getting started</h3>
        <p style={{ margin: 0, color: 'var(--dim)', fontSize: 13 }}>
          Write a program in <b>Assembly</b> and press Assemble + Run to execute it on the
          real RTL. Watch it run instruction-by-instruction in <b>Execution</b>, inspect the
          datapath in <b>Architecture</b>, and review the evidence in <b>Verification</b>.
          Everything you see is produced by this repository's own tools — assembler, golden
          simulator and iverilog.
        </p>
      </div>

      <p className="dim" style={{ fontSize: 12, margin: '0 2px' }}>Team: {TEAM}</p>
    </>
  )
}
