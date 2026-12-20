import { useCallback, useEffect, useState } from 'react'
import { explain, getJson, type Bench, type StageKey } from './api'

const PARTS: ReadonlyArray<readonly [StageKey, string]> = [
  ['download', 'Download'],
  ['extract_audio', 'Extract audio'],
  ['transcribe', 'Transcribe + translate'],
  ['synthesize', 'Synthesize voice'],
  ['mix', 'Mix'],
  ['mux', 'Mux'],
]

function dur(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.round(sec % 60)
  return h ? `${h}h ${m}m ${s}s` : m ? `${m}m ${s}s` : `${s}s`
}

export default function Benchmarks() {
  const [rows, setRows] = useState<Bench[] | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      setErr('')
      setRows(await getJson<Bench[]>('/benchmarks'))
    } catch (e) {
      setErr(explain(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className="panel">
      <div className="thead">
        <h2>BENCHMARKS</h2>
        <button type="button" className="btn" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      {rows && rows.length === 0 && <p className="note">No finished runs with timing data yet.</p>}
      {rows?.map((r) => {
        const parts = PARTS.map(([k, label]) => ({ k, label, v: r[k] ?? 0 })).filter((p) => p.v > 0)
        const sum = parts.reduce((acc, p) => acc + p.v, 0)
        const total = r.total || sum
        const scale = Math.max(total, sum) || 1
        const ratio = r.video_seconds ? total / r.video_seconds : 0
        return (
          <div className="bench" key={r.name}>
            <div className="bench-head">
              <strong>{r.name.length === 36 ? r.name.slice(0, 8) : r.name}</strong>
              <span className="note">
                model {r.model} · video {dur(r.video_seconds)} · total {dur(total)}
                {ratio > 0 && ` · ${ratio.toFixed(2)}× the video length`}
              </span>
            </div>
            <div className="stack" aria-hidden="true">
              {parts.map((p) => (
                <div key={p.k} className={`s-${p.k}`} style={{ width: `${(p.v / scale) * 100}%` }} />
              ))}
            </div>
            <table>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.k}>
                    <td>
                      <span className={`dot s-${p.k}`} /> {p.label}
                    </td>
                    <td>{dur(p.v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })}
    </section>
  )
}