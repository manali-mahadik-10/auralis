import json
import subprocess
from pathlib import Path

from .security import MAX_DURATION_SEC, validate_url


def fetch_metadata(url: str) -> dict:
    url = validate_url(url)
    out = subprocess.run(
        ["yt-dlp", "--dump-json", "--no-playlist", "--", url],
        capture_output=True, text=True, check=True, timeout=60,
    ).stdout
    meta = json.loads(out)
    if meta.get("duration", 0) > MAX_DURATION_SEC:
        raise ValueError("Video is too long")
    return {"title": meta["title"], "duration": meta["duration"]}


def download(url: str, workdir: Path) -> Path:
    url = validate_url(url)
    target = workdir / "source.mp4"
    if target.exists():
        return target  # resume support
    subprocess.run(
        ["yt-dlp", "--no-playlist", "--max-filesize", "4G",
         "-f", "bv*[height<=720]+ba/b[height<=720]",
         "--merge-output-format", "mp4",
         "-o", str(workdir / "source.%(ext)s"), "--", url],
        check=True, timeout=3600,
    )
    return target


def extract_audio(video: Path, workdir: Path) -> Path:
    wav = workdir / "audio.wav"
    if not wav.exists():
        subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(video), "-vn",
             "-ac", "1", "-ar", "16000", str(wav)],
            check=True, timeout=1800,
        )
    return wav