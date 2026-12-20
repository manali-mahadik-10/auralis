import { useEffect, useRef, useState } from 'react'
import { fmt } from './api'

type Props = {
  original: string | null
  dubbed: string | null
  seekReq: { t: number; n: number } | null
  onTime: (t: number) => void
  onDuration: (d: number) => void
}

export default function Players({ original, dubbed, seekReq, onTime, onDuration }: Props) {
  const a = useRef<HTMLVideoElement>(null) // original
  const b = useRef<HTMLVideoElement>(null) // dubbed (the clock)
  const resume = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [dur, setDur] = useState(0)
  const [rate, setRate] = useState(1)
  const [vol, setVol] = useState(1)
  const [dubbedAudio, setDubbedAudio] = useState(true)
  const ready = original !== null && dubbed !== null

  useEffect(() => {
    if (a.current) {
      a.current.muted = dubbedAudio
      a.current.volume = vol
    }
    if (b.current) {
      b.current.muted = !dubbedAudio
      b.current.volume = vol
    }
  }, [dubbedAudio, vol, ready])

  useEffect(() => {
    if (a.current) a.current.playbackRate = rate
    if (b.current) b.current.playbackRate = rate
  }, [rate, ready])

  useEffect(() => {
    if (!seekReq) return
    resume.current = seekReq.t
    if (a.current) a.current.currentTime = seekReq.t
    if (b.current) b.current.currentTime = seekReq.t
  }, [seekReq])

  const seekBoth = (t: number) => {
    resume.current = t
    if (a.current) a.current.currentTime = t
    if (b.current) b.current.currentTime = t
  }

  const toggle = () => {
    const x = a.current
    const y = b.current
    if (!x || !y) return
    if (playing) {
      x.pause()
      y.pause()
    } else {
      void Promise.all([x.play(), y.play()]).catch(() => {
        x.pause()
        y.pause()
      })
    }
  }

  return (
    <section className="panel players" aria-label="Video players">
      <div className="vgrid">
        <div className="vpanel">
          <div className="vhead">
            <span>ORIGINAL SOURCE VIDEO</span>
          </div>
          <div className="vbox">
            {ready ? (
              <video ref={a} src={original} playsInline preload="auto" />
            ) : (
              <div className="placeholder">The original video appears here</div>
            )}
          </div>
        </div>
        <div className="vpanel">
          <div className="vhead">
            <span>ENGLISH DUBBED OUTPUT</span>
            {ready && <span className="synced">SYNCED AUDIO</span>}
          </div>
          <div className="vbox">
            {ready ? (
              <video
                ref={b}
                src={dubbed}
                playsInline
                preload="auto"
                onPlay={() => setPlaying(true)}
                onPause={() => {
                  setPlaying(false)
                  a.current?.pause()
                }}
                onLoadedMetadata={() => {
                  const y = b.current
                  if (!y) return
                  setDur(y.duration)
                  onDuration(y.duration)
                  y.currentTime = resume.current
                  if (a.current) a.current.currentTime = resume.current
                }}
                onTimeUpdate={() => {
                  const y = b.current
                  const x = a.current
                  if (!y) return
                  resume.current = y.currentTime
                  setTime(y.currentTime)
                  onTime(y.currentTime)
                  if (x && Math.abs(x.currentTime - y.currentTime) > 0.3) x.currentTime = y.currentTime
                }}
              />
            ) : (
              <div className="placeholder">The dubbed video appears here</div>
            )}
          </div>
        </div>
      </div>

      <div className="controls">
        <button type="button" className="btn" onClick={toggle} disabled={!ready} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? '❚❚ Pause' : '▶ Play'}
        </button>
        <span className="clock">
          {fmt(time)} / {fmt(dur)}
        </span>
        <input
          className="seek"
          type="range"
          min={0}
          max={dur || 1}
          step={0.1}
          value={Math.min(time, dur || 1)}
          disabled={!ready}
          onChange={(e) => seekBoth(Number(e.target.value))}
          aria-label="Seek"
        />
        <label className="inline">
          <span className="sr-only">Volume</span>
          🔊
          <input type="range" min={0} max={1} step={0.05} value={vol} onChange={(e) => setVol(Number(e.target.value))} />
        </label>
        <label className="inline">
          <span className="sr-only">Speed</span>
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            {[0.75, 1, 1.25, 1.5].map((r) => (
              <option key={r} value={r}>
                {r}x
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          role="switch"
          aria-checked={dubbedAudio}
          className="mini-switch"
          onClick={() => setDubbedAudio((v) => !v)}
          disabled={!ready}
        >
          <span className="mini-track">
            <span className="mini-knob" />
          </span>
          {dubbedAudio ? 'Hearing: Dubbed' : 'Hearing: Original'}
        </button>
      </div>
    </section>
  )
}