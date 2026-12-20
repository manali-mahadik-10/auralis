import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { api, DEMO, LIVE_OK, setLive, explain, getBlobUrl, getJson, type Job, type Placement, type Segment } from './api'
import type { SceneColors } from './Hero3D'
import Logo from './Logo'
import Players from './Players'
import Transcript from './Transcript'
import Timeline from './Timeline'
import Benchmarks from './Benchmarks'

const Hero3D = lazy(() => import('./Hero3D'))

type Theme = 'light' | 'dark'
type StageState = 'idle' | 'active' | 'done' | 'failed'

const STAGES = [
  { id: 'download', label: 'Fetch & Extract', tool: 'yt-dlp + ffmpeg' },
  { id: 'transcribe', label: 'Transcribe & Translate', tool: 'faster-whisper' },
  { id: 'synthesize', label: 'Synthesize', tool: 'edge-tts' },
  { id: 'mix', label: 'Mix & Mux', tool: 'ffmpeg · video copied' },
] as const

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('auralis-theme', next)
    } catch {
      /* storage blocked: the choice just will not persist */
    }
    setTheme(next)
  }
  return { theme, toggle }
}

function usePrefs() {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [hidden, setHidden] = useState(() => document.hidden)
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const onMq = () => setReduced(mq.matches)
    const onVis = () => setHidden(document.hidden)
    mq.addEventListener('change', onMq)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      mq.removeEventListener('change', onMq)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
  return { reduced, hidden }
}

function useSceneColors(theme: Theme): SceneColors {
  return useMemo(() => {
    const s = getComputedStyle(document.documentElement)
    const get = (n: string, fallback: string) => s.getPropertyValue(n).trim() || fallback
    return { lit: get('--fill', '#22d3ee'), dim: get('--dim', '#1e293b'), glow: get('--glow', '#22d3ee') }
  }, [theme])
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

function Tilt({ state, children }: { state: StageState; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    el.style.setProperty('--ry', `${x * 12}deg`)
    el.style.setProperty('--rx', `${-y * 12}deg`)
  }
  const leave = () => {
    ref.current?.style.setProperty('--ry', '0deg')
    ref.current?.style.setProperty('--rx', '0deg')
  }
  return (
    <div ref={ref} className="stage tilt" data-state={state} onPointerMove={move} onPointerLeave={leave}>
      {children}
    </div>
  )
}

const MoonIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
)
const SunIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
)

export default function App() {
  const { theme, toggle } = useTheme()
  const { reduced, hidden } = usePrefs()
  const colors = useSceneColors(theme)
  const webgl = useMemo(webglAvailable, [])

  const [tab, setTab] = useState<'studio' | 'benchmarks'>('studio')
  const [showTerm, setShowTerm] = useState(true)
  const [url, setUrl] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const [pollTick, setPollTick] = useState(0)
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState('')
  const [log, setLog] = useState<string[]>([])
  const [timings, setTimings] = useState<Record<string, number>>({})
  const [original, setOriginal] = useState<string | null>(null)
  const [dubbed, setDubbed] = useState<string | null>(null)
  const [segments, setSegments] = useState<Segment[]>([])
  const [placements, setPlacements] = useState<Placement[]>([])
  const [pending, setPending] = useState<number[]>([])
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [seekReq, setSeekReq] = useState<{ t: number; n: number } | null>(null)

  const stamp = useRef<{ stage: string; at: number } | null>(null)
  const originalLoaded = useRef(false)

  useEffect(() => () => {
    if (dubbed) URL.revokeObjectURL(dubbed)
  }, [dubbed])
  useEffect(() => () => {
    if (original) URL.revokeObjectURL(original)
  }, [original])

  const noteStage = useCallback((j: Job) => {
    const now = Date.now()
    const prev = stamp.current
    if (!prev || prev.stage !== j.stage) {
      if (prev) setTimings((t) => ({ ...t, [prev.stage]: (now - prev.at) / 1000 }))
      stamp.current = { stage: j.stage, at: now }
      setLog((l) => [...l, `[${new Date().toLocaleTimeString()}] [INFO] ${j.stage}${j.message ? ' · ' + j.message : ''}`])
    }
    if (j.status === 'failed') setLog((l) => [...l, `[ERROR] ${j.message}`])
  }, [])

  const loadResults = useCallback(async (id: string) => {
    try {
      const [d, s] = await Promise.all([
        getBlobUrl(`/jobs/${id}/download`),
        getJson<Segment[]>(`/jobs/${id}/segments`),
      ])
      setDubbed(d)
      setSegments(s)
      setPending([])
      setPlacements(await getJson<Placement[]>(`/jobs/${id}/placements`).catch(() => []))
      if (!originalLoaded.current) {
        originalLoaded.current = true
        setOriginal(await getBlobUrl(`/jobs/${id}/source`))
      }
    } catch (e) {
      setError(explain(e))
    }
  }, [])

  // Demo mode (the Vercel site): show one finished dub from static files
  useEffect(() => {
    if (!DEMO) return
    setJob({ status: 'done', stage: 'done', progress: 1, message: 'Demo' })
    setLog([
      '[INFO] Demo mode: this is a finished dub of a short video.',
      '[INFO] Live dubbing needs the Python engine, which runs on a local machine.',
    ])
    void loadResults('demo')
  }, [loadResults])

  useEffect(() => {
      if (!jobId) return
    let stopped = false
    const tick = async () => {
      try {
        const j = await getJson<Job>(`/jobs/${jobId}`)
        if (stopped) return
        setJob(j)
        noteStage(j)
        if (j.status === 'running') return
        stopped = true
        clearInterval(timer)
        if (j.status === 'done') await loadResults(jobId)
      } catch (e) {
        if (!stopped) {
          stopped = true
          clearInterval(timer)
          setError(explain(e))
        }
      }
    }
    const timer = setInterval(tick, 1000)
    void tick()
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [jobId, pollTick, noteStage, loadResults])

  async function start() {
    if (!LIVE_OK) return
    setLive(true)
    setError('')
    setLog([])
    setTimings({})
    setJob(null)
    setOriginal(null)
    setDubbed(null)
    setSegments([])
    setPlacements([])
    setPending([])
    setTime(0)
    setDuration(0)
    setJobId(null)
    stamp.current = null
    originalLoaded.current = false
    try {
      const res = await api('/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      setJobId(((await res.json()) as { id: string }).id)
    } catch (e) {
      setError(explain(e))
    }
  }

  const saveLine = useCallback(
    async (id: number, text: string): Promise<string | null> => {
      if (!jobId) return 'Start a live dub first. Editing works on live jobs.'
      if (!jobId) return 'No job loaded.'
      try {
        const res = await api(`/jobs/${jobId}/segments/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        })
        const updated = (await res.json()) as Segment
        setSegments((s) => s.map((x) => (x.id === id ? updated : x)))
        setPending((p) => (p.includes(id) ? p : [...p, id]))
        return null
      } catch (e) {
        return explain(e)
      }
    },
    [jobId],
  )

  const rebuild = useCallback(async () => {
    if (!jobId) return
    try {
      await api(`/jobs/${jobId}/remix`, { method: 'POST' })
      setJob({ status: 'running', stage: 'mix', progress: 0, message: 'Rebuilding dub' })
      stamp.current = null
      setPollTick((n) => n + 1)
    } catch (e) {
      setError(explain(e))
    }
  }, [jobId])

  const seek = useCallback((t: number) => setSeekReq((r) => ({ t, n: (r?.n ?? 0) + 1 })), [])

  const activeId = useMemo(() => segments.find((s) => time >= s.start && time < s.end)?.id ?? null, [segments, time])

  const busy = job?.status === 'running'
  const pct = job ? Math.round(job.progress * 100) : 0
  const stageIdx = job ? (job.stage === 'done' ? STAGES.length : Math.max(0, STAGES.findIndex((s) => s.id === job.stage))) : -1
  const overall = !job ? null : job.status === 'done' ? 1 : (stageIdx + job.progress) / STAGES.length

  function stageState(i: number): StageState {
    if (!job) return 'idle'
    if (job.status === 'done') return 'done'
    if (job.status === 'failed') return i < stageIdx ? 'done' : i === stageIdx ? 'failed' : 'idle'
    return i < stageIdx ? 'done' : i === stageIdx ? 'active' : 'idle'
  }

  function stateText(s: StageState, i: number): string {
    const t = timings[STAGES[i].id]
    if (s === 'active') return `Processing ${pct}%`
    if (s === 'done') return `Complete${t ? ` · ${t.toFixed(0)}s` : ''}`
    if (s === 'failed') return 'Failed'
    return 'Waiting'
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="company">IDEALABS DIGITAL</span>
          <span className="slash">/</span>
          <Logo />
          <span className="name">AURALIS</span>
          <span className="badge">AUTOMATED VIDEO DUBBING SYSTEM</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={theme === 'light'}
          aria-label="Light theme"
          className="switch"
          onClick={toggle}
        >
          <span className={theme === 'dark' ? 'on' : ''}><MoonIcon /></span>
          <span className="track"><span className="knob" /></span>
          <span className={theme === 'light' ? 'on' : ''}><SunIcon /></span>
        </button>
      </header>

      <nav className="nav">
        <div className="tabs" role="tablist">
          <button type="button" role="tab" className="tab" aria-selected={tab === 'studio'} onClick={() => setTab('studio')}>
            STUDIO
          </button>
          <button type="button" role="tab" className="tab" aria-selected={tab === 'benchmarks'} onClick={() => setTab('benchmarks')}>
            BENCHMARKS
          </button>
        </div>
        <div className="tools">
          <button type="button" className="tool" aria-pressed={showTerm} onClick={() => setShowTerm((v) => !v)}>
            ›_ TERMINAL
          </button>
        </div>
      </nav>

      {tab === 'studio' && (
        <>
          <section className="hero" aria-label="Auralis overview">
            {webgl && (
              <div className="hero-canvas" aria-hidden="true">
                <Suspense fallback={null}>
                  <Hero3D progress={overall} busy={busy} colors={colors} animate={!reduced && !hidden} />
                </Suspense>
              </div>
            )}
            <div className="hero-text">
              <h1>
                Dub any video into <span>English.</span>
              </h1>
              <p>Paste a YouTube link. Auralis listens, translates, speaks and mixes, and the original picture is never re-encoded.</p>
              <div className="tags">
                <span>faster-whisper</span>
                <span>edge-tts</span>
                <span>ffmpeg</span>
              </div>
            </div>
          </section>

          <div className="studio-grid">
            <div className="col-main">
              <section className="panel urlbar">
                <div className="urlrow">
                  <label className="sr-only" htmlFor="url">YouTube URL</label>
                  <input
                    id="url"
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=..."
                    value={url}
                    disabled={!LIVE_OK}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                  <button type="button" className="primary" disabled={!LIVE_OK || busy || !url} onClick={() => void start()}>
                    {!LIVE_OK ? 'Live mode runs locally' : busy ? 'Working…' : 'Start Dubbing →'}
                  </button>
                </div>
                {error && <div className="error" role="alert">{error}</div>}
                {job?.status === 'failed' && <div className="error" role="alert">{job.message}</div>}
              </section>

              <div className="rail">
                {STAGES.map((s, i) => {
                  const st = stageState(i)
                  return (
                    <Tilt key={s.id} state={st}>
                      <div className="sname">{s.label}</div>
                      <div className="sstate">{stateText(st, i)}</div>
                      <div className="stool">{s.tool}</div>
                    </Tilt>
                  )
                })}
              </div>

              <Players original={original} dubbed={dubbed} seekReq={seekReq} onTime={setTime} onDuration={setDuration} />
            </div>

            <Transcript
              segments={segments}
              activeId={activeId}
              pending={pending}
              busy={busy}
              onSeek={seek}
              onSave={saveLine}
              onRebuild={() => void rebuild()}
            />
          </div>

          <Timeline segments={segments} placements={placements} time={time} duration={duration} onSeek={seek} />

          {showTerm && (
            <section className="terminal" aria-label="Log" aria-live="polite">
              {log.length ? log.join('\n') : '[INFO] Waiting for a job…'}
            </section>
          )}
        </>
      )}

      {tab === 'benchmarks' && <Benchmarks />}
    </div>
  )
}