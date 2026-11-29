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

  const SIG_DESC: Record<string, string> = {
    sine_mix: 'several sine tones mixed — the classic demo: keep the low tone, reject the high ones',
    sine_noise: 'a sine tone buried in broadband noise — tests noise reduction',
    square: 'square wave rich in harmonics — shows how the filter rounds sharp edges',
    chirp: 'a frequency that sweeps upward — shows exactly where the filter stops passing',
    step: 'an abrupt step — shows ringing, overshoot and how the filter settles',
  }
  type Preset = { name: string; method: string; ftype: string; order: number; wn: number | [number, number] }
  const FILTER_PRESETS: Preset[] = [
    { name: 'Noise reduction (low-pass)', method: 'butter', ftype: 'lowpass', order: 4, wn: 40 },
    { name: 'Remove drift (high-pass)', method: 'butter', ftype: 'highpass', order: 4, wn: 200 },
    { name: 'Isolate a tone (band-pass)', method: 'butter', ftype: 'bandpass', order: 4, wn: [60, 220] },
    { name: 'Gentle smoothing (low-pass)', method: 'bessel', ftype: 'lowpass', order: 3, wn: 80 },
  ]
  const doPreset = async (pr: Preset) => {
    if (!sig) return
    setMethod(pr.method); setFtype(pr.ftype); setOrder(pr.order)
    if (Array.isArray(pr.wn)) { setWn1(pr.wn[0]); setWn2(pr.wn[1]) } else setWn1(pr.wn)
    setErr(''); setApplied(null)
    try {
      const dsgn = await api.design({ method: pr.method, ftype: pr.ftype, order: pr.order, wn: pr.wn, fs: sig.fs })
      setDesign(dsgn)
      setApplied(await api.apply(dsgn, sig.x, filtfilt))
    } catch (e: any) { setErr(String(e.message ?? e)) }
  }

  return (
    <>
      {/* (1) signal input + filter configuration */}
      <div className="panel">
        <h3>Signal &amp; filter configuration</h3>
        <p className="dim" style={{ fontSize: 13, margin: '2px 0 8px' }}>
          <b>Software feature — not processor hardware.</b> This tunable filter is implemented in
          SciPy inside this dashboard application; it is separate from the DSD-8 Verilog processor
          and does not modify the RTL. Workflow: <b>1</b> pick or upload a signal → <b>2</b>
          configure the filter → <b>3</b> Design (compute coefficients) → <b>4</b> Apply (filter
          the samples) → <b>5</b> compare original vs filtered → <b>6</b> read the frequency
          response and attenuation below.
        </p>
        <div className="controls">
          <label className="dim">signal</label>
          <select value={presetName} onChange={e => loadPreset(e.target.value)}>
            {['sine_mix', 'sine_noise', 'square', 'chirp', 'step'].map(n => <option key={n}>{n}</option>)}
          </select>
          <label className="dim" title="Sampling frequency: how many samples per second the signal uses. Every cutoff below is expressed in the same unit.">fs (Hz)</label>
          <input type="number" value={fs} style={{ width: 80 }} onChange={e => setFs(Number(e.target.value))} />
          <span className="dim" style={{ fontSize: 12.5 }}>{sig?.source}</span>
        </div>
        <p className="dim" style={{ fontSize: 12.5, margin: '0 0 6px' }}>{SIG_DESC[presetName] ?? ''}</p>
        <div className="controls">
          <label className="dim" title="Which design algorithm computes the coefficients: butter = maximally flat; cheby1 = ripple in the passband; cheby2 = ripple in the stopband; ellip = ripple in both (sharpest); bessel = smoothest delay behaviour">method</label>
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
          <button className="primary" onClick={doApply} disabled={!design || !sig}>Apply filter</button>
        </div>
        <div className="controls">
          <span className="dim" style={{ fontSize: 12 }}>presets</span>
          {FILTER_PRESETS.map(pr => (
            <button key={pr.name} title="Sets method, type, order and cutoff(s), then designs and applies immediately" onClick={() => doPreset(pr)}>{pr.name}</button>
          ))}
        </div>
        <details className="fold">
          <summary>What these options mean (short reference)</summary>
          <table><tbody>
            <tr><td className="plain" style={{ width: 150 }}>method</td><td>the design algorithm that computes the coefficients from your specification: <b>butter</b> = maximally flat passband (smoothest); <b>cheby1</b> = steeper rolloff but ripple in the passband; <b>cheby2</b> = flat passband, ripple in the stopband; <b>ellip</b> = steepest transition, ripple in both bands; <b>bessel</b> = flattest group delay (least waveform distortion, gentlest rolloff)</td></tr>
            <tr><td className="plain">type</td><td>which frequency range survives: low-pass, high-pass, band-pass, band-stop</td></tr>
            <tr><td className="plain">order</td><td>filter complexity — higher = sharper cutoff, more ringing</td></tr>
            <tr><td className="plain">fs</td><td>sampling frequency of the signal; everything else is relative to it</td></tr>
            <tr><td className="plain">Wn</td><td>cutoff frequency(ies) — the edge(s) of the passband, in Hz</td></tr>
            <tr><td className="plain">zero-phase</td><td>forward+backward filtering (filtfilt): the output has no time delay, but it is <b>non-causal</b> — it uses future samples, so it only works on offline/recorded signals like these, not real-time streams; it also roughly doubles the effective attenuation</td></tr>
          </tbody></table>
        </details>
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
          {design ? <>
            <div className="listing"><table>
              <thead><tr><th>#</th><th>b0..b2 (numerator — zeros)</th><th>a0..a2 (denominator — poles)</th></tr></thead>
              <tbody>{design.sos.map((s, i) => (
                <tr key={i}><td>{i}</td><td>{s.slice(0, 3).map(v => v.toPrecision(4)).join(', ')}</td>
                  <td>{s.slice(3, 6).map(v => v.toPrecision(4)).join(', ')}</td></tr>
              ))}</tbody>
            </table></div>
            <p className="note">Each second-order section realises H(z) = (b0 + b1·z⁻¹ + b2·z⁻²) /
            (a0 + a1·z⁻¹ + a2·z⁻²) — the b coefficients place the zeros (they shape the stopband),
            the a coefficients place the poles (they set the resonance and stability). The
            cascade of sections is the complete filter; stability was checked from the poles
            above.</p>
          </> : <p className="dim">Design a filter first.</p>}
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
          <p className="dim" style={{ fontSize: 12.5, margin: '4px 0 0' }}>
            Time domain, first {showN} samples: the blue trace is the input, orange is the filtered
            output. A working low-pass looks smoother than the input; a high-pass removes slow
            drift; a band-pass keeps only the target tone.
          </p>
          <div className="kpis" style={{ marginTop: 10 }}>
            <div className="card"><div className="k">Processing time</div><div className="v small">{applied.processing_ms} ms</div></div>
            <div className="card"><div className="k">RMS in → out</div><div className="v small">{applied.rms_in} → {applied.rms_out}</div></div>
            <div className="card"><div className="k">Samples</div><div className="v small">{applied.n_samples}</div></div>
              <div className="card"><div className="k">Method</div><div className="v small">{filtfilt ? 'sosfiltfilt (zero-phase)' : 'sosfilt (causal)'}</div></div>
            </div>
          <p className="note" style={{ marginTop: 8 }}><b>Where each number comes from:</b>
          <b> configured</b> — method, type, order, Wn, fs (you set these);
          <b> calculated</b> — coefficients, SOS sections, poles (from the design step);
          <b> measured</b> — RMS in/out, component attenuation, processing time (computed from
          the actual filtered output, never assumed).</p>
        </> : <p className="dim">Design and apply a filter to see the comparison here.</p>}
      </div>

      {/* (3) frequency response + analysis */}
      <div className="row">
        <div className="panel col">
          <h3>Frequency response |H| (dB)</h3>
          {applied
            ? <>
              <LineChart series={[{ name: '|H|', color: '#0ca678', points: applied.resp_db }]} xLabel="Hz" yLabel="dB" />
              <p className="dim" style={{ fontSize: 12.5, margin: '4px 0 0' }}>
                The filter's own transfer function, <b>calculated from the designed coefficients</b>
                (theoretical response): how much each frequency is passed (0 dB = unchanged,
                −20 dB = kept at 10%). Read the cutoff as the knee where the curve starts
                falling. The FFT chart beside it is <b>measured</b> on the actual filtered output.
              </p>
            </>
            : <p className="dim">Apply a filter to see its frequency response.</p>}
        </div>
        <div className="panel col">
          <h3>FFT before / after (dB)</h3>
          {applied
            ? <>
              <LineChart series={[
                { name: 'input', color: '#0b7285', points: applied.fft_in_db.slice(0, 256) },
                { name: 'output', color: '#e8590c', points: applied.fft_out_db.slice(0, 256) },
              ]} xLabel="freq bin" yLabel="dB" />
              <p className="dim" style={{ fontSize: 12.5, margin: '4px 0 0' }}>
                Measured spectrum of the actual signals: blue peaks are the input's frequencies,
                orange the output's — peaks inside the passband survive, peaks outside drop.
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
