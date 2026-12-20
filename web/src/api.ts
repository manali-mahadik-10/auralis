export type Job = { status: 'running' | 'done' | 'failed'; stage: string; progress: number; message: string }
export type Segment = { id: number; start: number; end: number; text: string }
export type Placement = { id: number; tempo: number; start: number; end: number }
export type StageKey = 'download' | 'extract_audio' | 'transcribe' | 'synthesize' | 'mix' | 'mux'
export type Bench = { name: string; total: number; video_seconds: number; model: string } & Partial<Record<StageKey, number>>

export const DEMO = import.meta.env.VITE_DEMO === '1'
const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
// live dubbing is possible locally, or on a deployed site that has an API address
export const LIVE_OK = !DEMO || !!API_URL
let live = !DEMO

export function setLive(v: boolean) {
  live = v
}

export class ApiError extends Error {
  status: number
  constructor(status: number) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

const DEMO_FILES: Record<string, string> = {
  download: 'dubbed.mp4',
  source: 'source.mp4',
  segments: 'segments.json',
  placements: 'placements.json',
}

function demoUrl(path: string): string {
  if (path === '/benchmarks') return '/demo/benchmarks.json'
  const m = path.match(/^\/jobs\/demo\/(download|source|segments|placements)$/)
  if (!m) throw new ApiError(404)
  return `/demo/${DEMO_FILES[m[1]]}`
}

export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const url = live ? `${API_URL ?? '/api'}${path}` : demoUrl(path)
  const res = await fetch(url, init)
  if (!res.ok) throw new ApiError(res.status)
  return res
}

export async function getJson<T>(path: string): Promise<T> {
  return (await api(path)).json() as Promise<T>
}

export async function getBlobUrl(path: string): Promise<string> {
  return URL.createObjectURL(await (await api(path)).blob())
}

export function explain(e: unknown): string {
  if (e instanceof ApiError) {
    const map: Record<number, string> = {
      404: 'Not found.',
      409: 'The job is busy. Wait for it to finish.',
      422: 'Input rejected. Use an https YouTube link, and keep edited lines under 500 characters.',
      429: 'The queue is full. Try again later.',
      502: 'The voice service failed. Try again.',
    }
    return map[e.status] ?? `Request failed (${e.status}).`
  }
  return 'Cannot reach the live engine. It only works while the host PC is on. The demo above still works.'
}

const pad = (n: number) => String(n).padStart(2, '0')

export function fmt(t: number): string {
  const s = Math.max(0, Math.floor(t))
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  return h ? `${h}:${pad(m % 60)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`
}