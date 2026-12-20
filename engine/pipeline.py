import json
import time
from pathlib import Path
import os
from . import downloader, mixer, synthesizer, transcriber
MAX_SEC = int(os.environ.get("AURALIS_MAX_SEC", "10800"))

def run(url: str, workdir: Path, emit, voice="en-US-AriaNeural",
        model_size="small", bg_volume=0.0) -> Path:
    workdir.mkdir(parents=True, exist_ok=True)
    started = time.time()
    timings: dict = {}

    def timed(name, fn, *args):
        t0 = time.time()
        result = fn(*args)
        timings[name] = round(time.time() - t0, 1)
        return result

    meta = downloader.fetch_metadata(url)          # validates and checks limits first
        if meta["duration"] > MAX_SEC:
            raise ValueError("Video too long for this server")
    emit("download", 0.0, meta["title"])
    video = timed("download", downloader.download, url, workdir)
    audio = timed("extract_audio", downloader.extract_audio, video, workdir)
    emit("download", 1.0, "done")

    segments = timed("transcribe", transcriber.transcribe, audio, workdir,
                     meta["duration"], emit, model_size)
    tts_dir = timed("synthesize", synthesizer.synthesize, segments, voice, workdir, emit)
    dub_raw = timed("mix", mixer.build_dub_track, segments, tts_dir,
                    meta["duration"], workdir, emit)

    out = workdir / "dubbed.mp4"
    timed("mux", mixer.mux, video, dub_raw, out, bg_volume)

    timings["total"] = round(time.time() - started, 1)
    timings["video_seconds"] = meta["duration"]
    timings["model"] = model_size
    (workdir / "benchmark.json").write_text(json.dumps(timings, indent=2), encoding="utf-8")
    emit("done", 1.0, f"finished in {timings['total'] / 60:.1f} min")  # your benchmark number
    return out