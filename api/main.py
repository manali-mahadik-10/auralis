import json
import os
import re
import secrets
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, field_validator

from engine import mixer, pipeline, synthesizer
from engine.security import validate_url


def _load_env(path: str = ".env") -> None:
    f = Path(path)
    if not f.exists():
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, _, v = line.partition("=")
            os.environ.setdefault(k.strip(), v.strip())  # real environment variables win


_load_env()

API_KEY = os.environ.get("AURALIS_API_KEY", "")     # empty = no key (local use)
FRONTEND = os.environ.get("AURALIS_FRONTEND", "http://localhost:5173").rstrip("/")
MODEL = os.environ.get("AURALIS_MODEL", "base")
VOICE = os.environ.get("AURALIS_VOICE", "en-US-AriaNeural")
JOBS_DIR = Path("jobs")
UUID_RE = re.compile(r"^[0-9a-f-]{36}$")

app = FastAPI(docs_url=None, redoc_url=None)        # hide docs in production
app.add_middleware(CORSMiddleware,
                   allow_origins=list({FRONTEND, "http://localhost:5173"}),
                   allow_methods=["GET", "POST", "PUT"],
                   allow_headers=["X-API-Key", "Content-Type"])


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


pool = ThreadPoolExecutor(max_workers=1)            # one heavy job at a time
jobs: dict[str, dict] = {}
edit_lock = threading.Lock()


def auth(x_api_key: str = Header(default="")):
    if API_KEY and not secrets.compare_digest(x_api_key, API_KEY):
        raise HTTPException(401, "Unauthorized")


def _save(job_id: str):
    folder = JOBS_DIR / job_id
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "job.json").write_text(json.dumps(jobs[job_id]), encoding="utf-8")


def _get(job_id: str) -> dict:
    if not UUID_RE.match(job_id):                   # validate BEFORE touching any path
        raise HTTPException(404, "Not found")
    if job_id not in jobs:                          # server restarted: reload from disk
        f = JOBS_DIR / job_id / "job.json"
        if not f.exists():
            raise HTTPException(404, "Not found")
        jobs[job_id] = json.loads(f.read_text(encoding="utf-8"))
        if jobs[job_id].get("status") == "running":
            jobs[job_id].update(status="failed", message="Interrupted by restart")
    return jobs[job_id]


class JobIn(BaseModel):
    url: str

    @field_validator("url")
    @classmethod
    def check(cls, v):
        return validate_url(v)


class EditIn(BaseModel):
    text: str

    @field_validator("text")
    @classmethod
    def clean(cls, v):
        v = " ".join(v.split())
        if not 1 <= len(v) <= 500:
            raise ValueError("Text must be 1 to 500 characters")
        return v


def _work(job_id: str, url: str):
    def emit(stage, frac, msg=""):
        jobs[job_id].update(stage=stage, progress=round(frac, 3), message=msg)
    try:
        pipeline.run(url, JOBS_DIR / job_id, emit, voice=VOICE, model_size=MODEL)
        jobs[job_id]["status"] = "done"
    except ValueError as e:
        if "too long" in str(e):
            jobs[job_id].update(status="failed", message="Video is too long for this server")
        else:
            jobs[job_id].update(status="failed", message="Processing failed")
    except Exception:
        jobs[job_id].update(status="failed", message="Processing failed")  # generic on purpose
    _save(job_id)


def _remix(job_id: str):
    folder = JOBS_DIR / job_id

    def emit(stage, frac, msg=""):
        jobs[job_id].update(stage=stage, progress=round(frac, 3), message=msg)
    try:
        segs = json.loads((folder / "segments.json").read_text(encoding="utf-8"))
        total = mixer._duration(folder / "source.mp4")
        raw = mixer.build_dub_track(segs, folder / "tts", total, folder, emit)
        tmp = folder / "remix.mp4"
        mixer.mux(folder / "source.mp4", raw, tmp)
        os.replace(tmp, folder / "dubbed.mp4")      # swap only when the new file is complete
        jobs[job_id].update(status="done", stage="done", progress=1.0, message="Dub rebuilt")
    except Exception:
        jobs[job_id].update(status="failed", message="Rebuild failed")
    _save(job_id)


@app.post("/jobs", dependencies=[Depends(auth)])
def create(body: JobIn):
    if sum(j["status"] == "running" for j in jobs.values()) >= 3:
        raise HTTPException(429, "Queue is full")
    job_id = str(uuid.uuid4())
    jobs[job_id] = {"status": "running", "stage": "queued", "progress": 0, "message": ""}
    _save(job_id)
    pool.submit(_work, job_id, body.url)
    return {"id": job_id}


@app.get("/jobs/{job_id}", dependencies=[Depends(auth)])
def status(job_id: str):
    return _get(job_id)


@app.get("/jobs/{job_id}/segments", dependencies=[Depends(auth)])
def segments(job_id: str):
    _get(job_id)
    f = JOBS_DIR / job_id / "segments.json"
    if not f.exists():
        raise HTTPException(404, "Not found")
    return json.loads(f.read_text(encoding="utf-8"))


@app.get("/jobs/{job_id}/placements", dependencies=[Depends(auth)])
def placements(job_id: str):
    _get(job_id)
    f = JOBS_DIR / job_id / "placements.json"
    if not f.exists():
        raise HTTPException(404, "Not found")
    return json.loads(f.read_text(encoding="utf-8"))


@app.put("/jobs/{job_id}/segments/{seg_id}", dependencies=[Depends(auth)])
def edit_segment(job_id: str, seg_id: int, body: EditIn):
    job = _get(job_id)
    if job.get("status") != "done":
        raise HTTPException(409, "Job is busy")
    folder = JOBS_DIR / job_id
    with edit_lock:
        f = folder / "segments.json"
        if not f.exists():
            raise HTTPException(404, "Not found")
        segs = json.loads(f.read_text(encoding="utf-8"))
        seg = next((s for s in segs if s["id"] == seg_id), None)
        if seg is None:
            raise HTTPException(404, "Not found")
        try:
            synthesizer.synthesize_one(body.text, VOICE, folder / "tts" / f"{seg_id}.mp3")
        except Exception:
            raise HTTPException(502, "Voice service failed")
        seg["text"] = body.text
        f.write_text(json.dumps(segs, ensure_ascii=False), encoding="utf-8")
    return seg


@app.post("/jobs/{job_id}/remix", dependencies=[Depends(auth)])
def remix(job_id: str):
    job = _get(job_id)
    if job.get("status") != "done":
        raise HTTPException(409, "Job is busy")
    job.update(status="running", stage="mix", progress=0, message="Rebuilding dub")
    _save(job_id)
    pool.submit(_remix, job_id)
    return {"id": job_id}


@app.get("/jobs/{job_id}/source", dependencies=[Depends(auth)])
def source(job_id: str):
    _get(job_id)
    f = JOBS_DIR / job_id / "source.mp4"
    if not f.exists():
        raise HTTPException(404, "Not found")
    return FileResponse(f, media_type="video/mp4")


@app.get("/jobs/{job_id}/download", dependencies=[Depends(auth)])
def download(job_id: str):
    if _get(job_id).get("status") != "done":
        raise HTTPException(404, "Not found")
    return FileResponse(JOBS_DIR / job_id / "dubbed.mp4", media_type="video/mp4")


@app.get("/benchmarks", dependencies=[Depends(auth)])
def benchmarks():
    out = []
    if JOBS_DIR.exists():
        for d in sorted(JOBS_DIR.iterdir()):
            f = d / "benchmark.json"
            if d.is_dir() and f.exists():
                try:
                    out.append({"name": d.name, **json.loads(f.read_text(encoding="utf-8"))})
                except ValueError:
                    continue
    return out