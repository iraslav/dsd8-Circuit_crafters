import React, { useEffect, useState } from 'react'
import { api } from '../api'
import { LineChart } from '../charts'

// Tunable Digital Filter — three clean areas: (1) signal + configuration,
// (2) signal comparison, (3) frequency analysis. Coefficients and detailed
// numeric tables live in expandable sections. The DSP engine is unchanged.
export function FilterPage() {
  const [presetName, setPresetName] = useState('sine_mix')
  const [sig, setSig] = useState<{ x: number[]; fs: number; source: string } | null>(null)
  const [method, setMethod] = useState('butter')
  const [ftype, setFtype] = useState('lowpass')
  const [order, setOrder] = useState(4)
  const [wn1, setWn1] = useState(40)
  const [wn2, setWn2] = useState(120)
  const [fs, setFs] = useState(1000)
  const [filtfilt, setFiltfilt] = useState(false)
  const [design, setDesign] = useState<import('../api').FilterDesign | null>(null)
  const [applied, setApplied] = useState<import('../api').FilterApply | null>(null)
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

  // never-empty charts: a demonstration-ready default design is applied as
  // soon as a signal is available, and the existing design re-applies to every
  // newly loaded signal
  useEffect(() => {
    if (!sig) return
    let cancelled = false
    const ensure = async () => {
      try {
        const d = design ?? (await api.design({ method: 'butter', ftype: 'lowpass', order: 4, wn: 40, fs: sig.fs }))
        if (cancelled) return
        setDesign(d)
        setApplied(await api.apply(d, sig.x, filtfilt))
      } catch (e: any) { setErr(String(e.message ?? e)) }
    }
    ensure()
    return () => { cancelled = true }
  }, [sig])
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
      {/* (1) signal input + filter configuration */}
      <div className="panel">
        <h3>Signal &amp; filter configuration</h3>
        <div className="controls">
          <label className="dim">signal</label>
          <select value={presetName} onChange={e => loadPreset(e.target.value)}>
            {['sine_mix', 'sine_noise', 'square', 'chirp', 'step'].map(n => <option key={n}>{n}</option>)}
          </select>
          <label className="dim">fs (Hz)</label>
          <input type="number" value={fs} style={{ width: 80 }} onChange={e => setFs(Number(e.target.value))} />
          <span className="dim" style={{ fontSize: 12.5 }}>{sig?.source}</span>
        </div>
        <div className="controls">
          <label className="dim">method</label>
          <select value={method} onChange={e => setMethod(e.target.value)}>
            {['butter', 'cheby1', 'cheby2', 'ellip', 'bessel'].map(m => <option key={m}>{m}</option>)}
          </select>
          <label className="dim">type</label>
          <select value={ftype} onChange={e => setFtype(e.target.value)}>
            {['lowpass', 'highpass', 'bandpass', 'bandstop'].map(f => <option key={f}>{f}</option>)}
          </select>
          <label className="dim">order</label>
          <input type="number" min={1} max={10} value={order} style={{ width: 56 }} onChange={e => setOrder(Number(e.target.value))} />
          <label className="dim">{isBand ? 'Wn1 / Wn2 (Hz)' : 'Wn (Hz)'}</label>
          <input type="number" value={wn1} style={{ width: 76 }} onChange={e => setWn1(Number(e.target.value))} />
          {isBand && <input type="number" value={wn2} style={{ width: 76 }} onChange={e => setWn2(Number(e.target.value))} />}
          <label className="dim"><input type="checkbox" checked={filtfilt} onChange={e => setFiltfilt(e.target.checked)} /> zero-phase</label>
          <span style={{ flex: 1 }} />
          <button onClick={doDesign} disabled={!sig}>Design</button>
          <button className="primary" onClick={doApply} disabled={!design || !sig}>Apply filter</button>
        </div>
        {err && <div className="errbox">{err}</div>}
        {design && (
          <p className="mono dim" style={{ marginBottom: 0 }}>
            stability: <span className={design.stable ? 'good' : 'bad'}>{design.stable ? 'stable' : 'UNSTABLE'}</span>
            {' '}· {design.n_sections} SOS sections · max|pole| {design.poles_abs_max.toFixed(3)}
          </p>
        )}
        <details className="fold">
          <summary>Upload your own signal (CSV, one numeric column)</summary>
          <textarea rows={3} value={csv} onChange={e => setCsv(e.target.value)}
            placeholder="header line is optional; one numeric column" style={{ marginBottom: 8 }} />
          <button onClick={() => doUpload()} disabled={!csv}>Upload CSV</button>
        </details>
        <details className="fold" open={!!design}>
          <summary>Coefficients (second-order sections)</summary>
          {design ? <div className="listing"><table>
            <thead><tr><th>#</th><th>b0..b2</th><th>a0..a2</th></tr></thead>
            <tbody>{design.sos.map((s, i) => (
              <tr key={i}><td>{i}</td><td>{s.slice(0, 3).map(v => v.toPrecision(4)).join(', ')}</td>
                <td>{s.slice(3, 6).map(v => v.toPrecision(4)).join(', ')}</td></tr>
            ))}</tbody>
          </table></div> : <p className="dim">Design a filter first.</p>}
        </details>
      </div>

      {/* (2) signal comparison */}
      <div className="panel">
        <h3>Original vs filtered signal</h3>
        {applied ? <>
          <LineChart series={[
            { name: 'original', color: '#0b7285', points: xShow },
            { name: 'filtered', color: '#e8590c', points: applied.y.slice(0, showN) },
          ]} xLabel="sample" />
          <div className="kpis" style={{ marginTop: 10 }}>
            <div className="card"><div className="k">Processing time</div><div className="v small">{applied.processing_ms} ms</div></div>
            <div className="card"><div className="k">RMS in → out</div><div className="v small">{applied.rms_in} → {applied.rms_out}</div></div>
            <div className="card"><div className="k">Samples</div><div className="v small">{applied.n_samples}</div></div>
            <div className="card"><div className="k">Method</div><div className="v small">{filtfilt ? 'sosfiltfilt (zero-phase)' : 'sosfilt (causal)'}</div></div>
          </div>
        </> : <p className="dim">Design and apply a filter to see the comparison here.</p>}
      </div>

      {/* (3) frequency response + analysis */}
      <div className="row">
        <div className="panel col">
          <h3>Frequency response |H| (dB)</h3>
          {applied
            ? <LineChart series={[{ name: '|H|', color: '#0ca678', points: applied.resp_db }]} xLabel="Hz" yLabel="dB" />
            : <p className="dim">Apply a filter to see its frequency response.</p>}
        </div>
        <div className="panel col">
          <h3>FFT before / after (dB)</h3>
          {applied
            ? <LineChart series={[
                { name: 'input', color: '#0b7285', points: applied.fft_in_db.slice(0, 256) },
                { name: 'output', color: '#e8590c', points: applied.fft_out_db.slice(0, 256) },
              ]} xLabel="freq bin" yLabel="dB" />
            : <p className="dim">Apply a filter to see the FFT comparison.</p>}
        </div>
      </div>
      {applied && (
        <div className="panel">
          <details className="fold">
            <summary>Measured component attenuation (from FFT peaks)</summary>
            <table>
              <thead><tr><th>freq (Hz)</th><th>in (dB)</th><th>out (dB)</th><th>attenuation</th></tr></thead>
              <tbody>{applied.components.map((c, i) => (
                <tr key={i}><td>{c.freq_hz}</td><td>{c.in_db}</td><td>{c.out_db}</td>
                  <td className={c.attenuation_db > 0 ? 'good' : ''}>{c.attenuation_db} dB</td></tr>
              ))}</tbody></table>
            <p className="note">Peak-based metrics from a Hanning-windowed FFT; short records
            show spectral-leakage rows — a documented metric limitation, not a filter defect.</p>
          </details>
        </div>
      )}
    </>
  )
}
