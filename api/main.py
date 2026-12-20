import os
import re
import secrets
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, field_validator

from engine import pipeline
from engine.security import validate_url

API_KEY = os.environ["AURALIS_API_KEY"]            # no default: fail loudly if missing
FRONTEND = os.environ.get("AURALIS_FRONTEND", "http://localhost:5173")
JOBS_DIR = Path("jobs")
UUID_RE = re.compile(r"^[0-9a-f-]{36}$")

app = FastAPI(docs_url=None, redoc_url=None)        # hide docs in production
app.add_middleware(CORSMiddleware, allow_origins=[FRONTEND],
                   allow_methods=["GET", "POST"], allow_headers=["X-API-Key", "Content-Type"])

pool = ThreadPoolExecutor(max_workers=1)            # one heavy job at a time
jobs: dict[str, dict] = {}


def auth(x_api_key: str = Header(default="")):
    if not secrets.compare_digest(x_api_key, API_KEY):   # constant-time compare
        raise HTTPException(401, "Unauthorized")


class JobIn(BaseModel):
    url: str

    @field_validator("url")
    @classmethod
    def check(cls, v):
        return validate_url(v)


def _work(job_id: str, url: str):
    def emit(stage, frac, msg=""):
        jobs[job_id].update(stage=stage, progress=round(frac, 3), message=msg)
    try:
        pipeline.run(url, JOBS_DIR / job_id, emit)
        jobs[job_id]["status"] = "done"
    except Exception:
        jobs[job_id].update(status="failed", message="Processing failed")  # generic on purpose


@app.post("/jobs", dependencies=[Depends(auth)])
def create(body: JobIn):
    if sum(j["status"] == "running" for j in jobs.values()) >= 3:
        raise HTTPException(429, "Queue is full")
    job_id = str(uuid.uuid4())
    jobs[job_id] = {"status": "running", "stage": "queued", "progress": 0, "message": ""}
    pool.submit(_work, job_id, body.url)
    return {"id": job_id}


@app.get("/jobs/{job_id}", dependencies=[Depends(auth)])
def status(job_id: str):
    if not UUID_RE.match(job_id) or job_id not in jobs:
        raise HTTPException(404, "Not found")
    return jobs[job_id]


@app.get("/jobs/{job_id}/download", dependencies=[Depends(auth)])
def download(job_id: str):
    if not UUID_RE.match(job_id) or jobs.get(job_id, {}).get("status") != "done":
        raise HTTPException(404, "Not found")
    return FileResponse(JOBS_DIR / job_id / "dubbed.mp4", media_type="video/mp4")