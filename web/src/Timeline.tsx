import { useRef, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { fmt, type Placement, type Segment } from './api'

type Props = {
  segments: Segment[]
  placements: Placement[]
  time: number
  duration: number
  onSeek: (t: number) => void
}

const SPAN = 40

export default function Timeline({ segments, placements, time, duration, onSeek }: Props) {
  const lanes = useRef<HTMLDivElement>(null)
  const span = Math.min(SPAN, duration > 0 ? duration : SPAN)
  const start = Math.max(0, Math.min(time - span * 0.25, Math.max(0, duration - span)))
  const end = start + span
  const pct = (t: number) => ((t - start) / span) * 100

  const ticks: number[] = []
  for (let t = Math.ceil(start / 5) * 5; t <= end; t += 5) ticks.push(t)

  function inWindow<T extends { start: number; end: number }>(items: T[]): T[] {
    return items.filter((i) => i.end > start && i.start < end)
  }

  const blockStyle = (s: number, e: number) => {
    const left = Math.max(0, pct(s))
    const right = Math.min(100, pct(e))
    return { left: `${left}%`, width: `${Math.max(0.4, right - left)}%` }
  }

  function click(e: ReactMouseEvent<HTMLDivElement>) {
    const el = lanes.current
    if (!el || duration <= 0) return
    const r = el.getBoundingClientRect()
    onSeek(start + ((e.clientX - r.left) / r.width) * span)
  }

  function key(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowRight') onSeek(Math.min(duration, time + 2))
    if (e.key === 'ArrowLeft') onSeek(Math.max(0, time - 2))
  }

  const playhead = Math.min(100, Math.max(0, pct(time)))

  return (
    <section className="panel timeline" aria-label="Timeline">
      <div className="tl-grid">
        <div className="tl-labels">
          <div className="tl-spacer" />
          <div className="tl-label">🎤 Original speech (detected)</div>
          <div className="tl-label">🗣 English dubbed voice (AI)</div>
        </div>
        <div
          className="tl-lanes"
          ref={lanes}
          tabIndex={0}
          role="slider"
          aria-label="Timeline playhead"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          onClick={click}
          onKeyDown={key}
        >
          <div className="tl-ruler">
            {ticks.map((t) => (
              <span key={t} style={{ left: `${pct(t)}%` }}>
                {fmt(t)}
              </span>
            ))}
          </div>
          <div className="tl-lane">
            {inWindow(segments).map((s) => (
              <div key={s.id} className="blk orig" style={blockStyle(s.start, s.end)} />
            ))}
          </div>
          <div className="tl-lane">
            {inWindow(placements).map((p) => (
              <div key={p.id} className="blk dub" style={blockStyle(p.start, p.end)}>
                {p.tempo > 1.005 && <span className="speed">{p.tempo.toFixed(2)}x</span>}
              </div>
            ))}
          </div>
          {duration > 0 && <div className="tl-playhead" style={{ left: `${playhead}%` }} />}
        </div>
      </div>
      {duration <= 0 && <p className="note">The timeline fills in when the dub is ready. Click it to seek, or use the arrow keys.</p>}
    </section>
  )
}