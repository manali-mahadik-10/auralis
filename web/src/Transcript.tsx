import { memo, useEffect, useRef, useState } from 'react'
import { fmt, type Segment } from './api'

type Props = {
  segments: Segment[]
  activeId: number | null
  pending: number[]
  busy: boolean
  onSeek: (t: number) => void
  onSave: (id: number, text: string) => Promise<string | null>
  onRebuild: () => void
}

function Transcript({ segments, activeId, pending, busy, onSeek, onSave, onRebuild }: Props) {
  const [filter, setFilter] = useState<'all' | 'edited'>('all')
  const [selected, setSelected] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const rows = useRef<Record<number, HTMLDivElement | null>>({})

  useEffect(() => {
    if (activeId === null || selected !== null) return
    const el = box.current
    const row = rows.current[activeId]
    if (!el || !row) return
    el.scrollTo({ top: row.offsetTop - el.clientHeight / 3, behavior: 'smooth' })
  }, [activeId, selected])

  const shown = filter === 'edited' ? segments.filter((s) => pending.includes(s.id)) : segments

  function open(s: Segment) {
    onSeek(s.start)
    if (selected !== s.id) {
      setSelected(s.id)
      setDraft(s.text)
      setMsg('')
    }
  }

  async function save(id: number) {
    setSaving(true)
    setMsg('')
    const err = await onSave(id, draft)
    setSaving(false)
    setMsg(err ?? 'Line re-voiced. Press “Rebuild dub” to hear it in the video.')
  }

  return (
    <aside className="panel transcript" aria-label="Transcript">
      <div className="thead">
        <h2>TRANSCRIPT</h2>
        <button type="button" className="primary small" disabled={busy || pending.length === 0} onClick={onRebuild}>
          Rebuild dub ({pending.length})
        </button>
      </div>
      <div className="chips" role="tablist">
        <button type="button" role="tab" aria-selected={filter === 'all'} className="chipbtn" onClick={() => setFilter('all')}>
          All
        </button>
        <button type="button" role="tab" aria-selected={filter === 'edited'} className="chipbtn" onClick={() => setFilter('edited')}>
          Re-voiced
        </button>
      </div>
      <div className="tlist" ref={box}>
        {segments.length === 0 && <p className="note">The English transcript appears here when the dub is ready. Click a line to jump to it, then edit and re-voice it.</p>}
        {shown.map((s) => {
          const isSel = selected === s.id
          return (
            <div
              key={s.id}
              ref={(el) => {
                rows.current[s.id] = el
              }}
              className={`seg${activeId === s.id ? ' active' : ''}${isSel ? ' selected' : ''}`}
            >
              <button type="button" className="seg-head" onClick={() => open(s)}>
                <span className="seg-time">
                  [{fmt(s.start)} – {fmt(s.end)}]
                </span>
                {pending.includes(s.id) && <span className="chip">re-voiced</span>}
                <span className="seg-text">{s.text}</span>
              </button>
              {isSel && (
                <div className="seg-edit">
                  <label className="sr-only" htmlFor={`edit-${s.id}`}>
                    Edit English line
                  </label>
                  <textarea id={`edit-${s.id}`} rows={3} maxLength={500} value={draft} onChange={(e) => setDraft(e.target.value)} />
                  <div className="seg-actions">
                    <button
                      type="button"
                      className="primary small"
                      disabled={busy || saving || draft.trim() === '' || draft.trim() === s.text}
                      onClick={() => void save(s.id)}
                    >
                      {saving ? 'Re-voicing…' : 'Re-voice this line'}
                    </button>
                    <span className="note">{draft.length}/500</span>
                  </div>
                  {msg && <p className="note" role="status">{msg}</p>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </aside>
  )
}

export default memo(Transcript)