import React, { useEffect, useState } from 'react'
import { api } from '../api'
import { LineChart } from '../charts'

// Tunable Digital Filter — a software DSP laboratory inside the dashboard
// (separate from the Verilog processor): pick a signal, configure and design
// a filter, apply it, and compare original vs filtered with frequency
// analysis. Coefficients and advanced details stay in collapsed sections.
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

  const SIGNALS: { key: string; label: string }[] = [
    { key: 'sine', label: 'Sine Wave' },
    { key: 'sine_mix', label: 'Mixed Sine Waves' },
    { key: 'square', label: 'Square Wave' },
    { key: 'triangle', label: 'Triangle Wave' },
    { key: 'sawtooth', label: 'Sawtooth Wave' },
    { key: 'step', label: 'Step Signal' },
    { key: 'impulse', label: 'Impulse Signal' },
    { key: 'white_noise', label: 'White Noise' },
  ]
  const METHOD_DESC: Record<string, string> = {
    butter: 'Butterworth: smooth response without passband ripples.',
    cheby1: 'Chebyshev I: sharper filtering with passband ripples.',
    cheby2: 'Chebyshev II: sharper filtering with stopband ripples.',
    ellip: 'Elliptic: very sharp filtering with ripples in both bands.',
    bessel: 'Bessel: better preservation of signal shape and timing.',
  }

  const loadPreset = async (name: string, f = fs) => {
    setErr(''); try {
      const s = await api.signal(name, f)
      setSig({ x: s.x, fs: s.fs, source: `generated signal “${name}” (${s.x.length} samples at fs ${s.fs} Hz)` })
      setPresetName(name)
    } catch (e: any) { setErr(String(e.message ?? e)) }
  }
  useEffect(() => { loadPreset('sine_mix') }, [])

  // regenerate the generated signal when fs changes (uploaded CSVs keep their data)
  useEffect(() => {
    if (sig && !sig.source.includes('uploaded')) loadPreset(presetName, fs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fs])

  // frequency validation — never silently accept an invalid configuration
  const configError = (): string | null => {
    if (!(fs > 0)) return 'Sampling frequency fs must be a positive number.'
    const vals = isBand ? [wn1, wn2] : [wn1]
    if (vals.some(v => !(v > 0))) return 'Cutoff frequency Wn must be positive.'
    if (vals.some(v => v >= fs / 2)) return `Cutoff frequency must stay below fs/2 = ${fs / 2} Hz (Nyquist).`
    if (isBand && wn1 >= wn2) return 'Lower cutoff Wn1 must be smaller than upper cutoff Wn2.'
    return null
  }
  const doDesign = async () => {
    const v = configError()
    if (v) { setErr(v); return }
    setErr(''); setApplied(null)
    try { setDesign(await api.design({ method, ftype, order, wn: isBand ? [wn1, wn2] : wn1, fs })) }
    catch (e: any) { setErr(String(e.message ?? e)) }
  }
  const doApply = async () => {
    if (!design || !sig) return
    const v = configError()
    if (v) { setErr(v); return }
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

  // outdated indicators, derived from the design object itself (no guessing)
  const cfgWn = isBand ? `${wn1},${wn2}` : String(wn1)
  const designStale = !!design && (design.method !== method || design.ftype !== ftype ||
    design.order !== order || design.fs !== fs || design.wn_hz.join(',') !== cfgWn)
  const resultStale = !!applied && (designStale || applied.filtfilt !== filtfilt)

  // presets (supported configurations only)
  const FILTER_PRESETS = [
    { name: 'Noise reduction (low-pass)', method: 'butter', ftype: 'lowpass', order: 4, wn: 40 as number | [number, number] },
    { name: 'Remove drift (high-pass)', method: 'butter', ftype: 'highpass', order: 4, wn: 200 as number | [number, number] },
    { name: 'Isolate a tone (band-pass)', method: 'butter', ftype: 'bandpass', order: 4, wn: [60, 220] as number | [number, number] },
    { name: 'Gentle smoothing (low-pass)', method: 'bessel', ftype: 'lowpass', order: 3, wn: 80 as number | [number, number] },
  ]
  const doPreset = async (pr: typeof FILTER_PRESETS[number]) => {
    if (!sig) return
    setMethod(pr.method); setFtype(pr.ftype); setOrder(pr.order)
    if (Array.isArray(pr.wn)) { setWn1(pr.wn[0]); setWn2(pr.wn[1]) } else setWn1(pr.wn)
    setErr(''); setApplied(null)
    try {
      const d = await api.design({ method: pr.method, ftype: pr.ftype, order: pr.order, wn: pr.wn, fs: sig.fs })
      setDesign(d)
      setApplied(await api.apply(d, sig.x, filtfilt))
    } catch (e: any) { setErr(String(e.message ?? e)) }
  }

  return (
    <>
      {/* (1) signal input + filter configuration */}
      <div className="panel">
        <h3>Signal &amp; Filter Configuration</h3>
        <p className="dim" style={{ fontSize: 12.5, margin: '2px 0 8px' }}>
          A software DSP feature of this dashboard — separate from the Verilog processor hardware.
        </p>
        <div className="controls">
          <label className="dim">signal</label>
          <select value={presetName} onChange={e => loadPreset(e.target.value)}>
            {SIGNALS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <label className="dim" title="Sampling frequency: how many samples per second the signal uses. Every cutoff below is expressed in the same unit.">fs (Hz)</label>
          <input type="number" value={fs} style={{ width: 80 }} onChange={e => setFs(Number(e.target.value))} />
          <span className="dim" style={{ fontSize: 12.5 }}>{sig?.source}</span>
        </div>
        <div className="controls">
          <label className="dim" title="Which design algorithm computes the coefficients">method</label>
          <select value={method} onChange={e => setMethod(e.target.value)}>
            {['butter', 'cheby1', 'cheby2', 'ellip', 'bessel'].map(m => <option key={m}>{m}</option>)}
          </select>
          <label className="dim" title="lowpass keeps low frequencies and blocks high ones; highpass is the reverse; bandpass keeps only one band; bandstop removes one band">type</label>
          <select value={ftype} onChange={e => setFtype(e.target.value)}>
            {['lowpass', 'highpass', 'bandpass', 'bandstop'].map(f => <option key={f}>{f}</option>)}
          </select>
          <label className="dim" title="Filter complexity: a higher order gives a sharper transition between pass and stop, at the cost of more ringing and computation">order</label>
          <input type="number" min={1} max={10} value={order} style={{ width: 56 }} onChange={e => setOrder(Number(e.target.value))} />
          <label className="dim" title="Cutoff frequency(ies) — where the filter starts attenuating. Band filters take two edges (Wn1, Wn2)">{isBand ? 'Wn1 / Wn2 (Hz)' : 'Wn (Hz)'}</label>
          <input type="number" value={wn1} style={{ width: 76 }} onChange={e => setWn1(Number(e.target.value))} />
          {isBand && <input type="number" value={wn2} style={{ width: 76 }} onChange={e => setWn2(Number(e.target.value))} />}
          <label className="dim" title="Zero-phase (filtfilt) filters forward and backward, so the output has no time delay; the default causal filter (sosfilt) introduces a small lag"><input type="checkbox" checked={filtfilt} onChange={e => setFiltfilt(e.target.checked)} /> zero-phase</label>
          <span style={{ flex: 1 }} />
          <button onClick={doDesign} disabled={!sig}>Design</button>
          <button className="primary" onClick={doApply} disabled={!design || !sig}>Apply Filter</button>
        </div>
        <p className="dim" style={{ fontSize: 12.5, margin: '0 0 6px' }}>{METHOD_DESC[method]}</p>
        {designStale && <p className="note" style={{ margin: '0 0 6px' }}>Settings changed since the last
        Design — press <b>Design</b> again to update the coefficients.</p>}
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
            <thead><tr><th>#</th><th>b0..b2 (numerator)</th><th>a0..a2 (denominator)</th></tr></thead>
            <tbody>{design.sos.map((s, i) => (
              <tr key={i}><td>{i}</td><td>{s.slice(0, 3).map(v => v.toPrecision(4)).join(', ')}</td>
                <td>{s.slice(3, 6).map(v => v.toPrecision(4)).join(', ')}</td></tr>
            ))}</tbody>
          </table></div> : <p className="dim">Design a filter first.</p>}
        </details>
      </div>

      {/* (2) main output: original vs filtered */}
      <div className="panel">
        <h3>Original vs Filtered Signal</h3>
        {applied ? <>
          <LineChart series={[
            { name: 'original', color: '#0b7285', points: xShow },
            { name: 'filtered', color: '#e8590c', points: applied.y.slice(0, showN) },
          ]} xLabel="Sample" yLabel="Amplitude" />
          <p className="dim" style={{ fontSize: 12.5, margin: '4px 0 0' }}>
            Blue = input, orange = filtered output (first {showN} samples).
          </p>
          {resultStale && <p className="note" style={{ margin: '6px 0 0' }}>The filtered result shown was
          computed with previous settings — press <b>Apply Filter</b> again to update it.</p>}
          <div className="kpis" style={{ marginTop: 10 }}>
            <div className="card"><div className="k">Processing time</div><div className="v small">{applied.processing_ms} ms</div></div>
            <div className="card"><div className="k">RMS in → out</div><div className="v small">{applied.rms_in} → {applied.rms_out}</div></div>
            <div className="card"><div className="k">Samples</div><div className="v small">{applied.n_samples}</div></div>
            <div className="card"><div className="k">Method</div><div className="v small">{filtfilt ? 'sosfiltfilt (zero-phase)' : 'sosfilt (causal)'}</div></div>
          </div>
          <p className="note" style={{ marginTop: 8 }}>Configured: fs, Wn, order · calculated:
          coefficients · measured: RMS, attenuation, processing time.</p>
        </> : <p className="dim">Design and apply a filter to see the comparison here.</p>}
      </div>

      {/* (3) frequency analysis */}
      <div className="row">
        <div className="panel col">
          <h3>Frequency Response |H| (dB)</h3>
          {applied
            ? <>
              <LineChart series={[{ name: '|H|', color: '#0ca678', points: applied.resp_db }]} xLabel="Hz" yLabel="dB" />
              <p className="dim" style={{ fontSize: 12.5, margin: '4px 0 0' }}>
                Calculated from the designed coefficients — how much of each frequency survives.
                Near 0 dB = passband, strongly negative = stopband, Wn = cutoff.
              </p>
            </>
            : <p className="dim">Apply a filter to see its frequency response.</p>}
        </div>
        <div className="panel col">
          <h3>FFT Before / After (dB)</h3>
          {applied
            ? <>
              <LineChart series={[
                { name: 'input', color: '#0b7285', points: applied.fft_in_db.slice(0, 256) },
                { name: 'output', color: '#e8590c', points: applied.fft_out_db.slice(0, 256) },
              ]} xLabel="freq bin" yLabel="dB" />
              <p className="dim" style={{ fontSize: 12.5, margin: '4px 0 0' }}>
                Measured from the actual samples — blue peaks = input, orange = output; peaks
                outside the passband drop (bin × fs / N = Hz).
              </p>
            </>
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
