import time
from pathlib import Path

from . import downloader, mixer, synthesizer, transcriber


def run(url: str, workdir: Path, emit, voice="en-US-AriaNeural",
        model_size="small", bg_volume=0.0) -> Path:
    workdir.mkdir(parents=True, exist_ok=True)
    started = time.time()

    meta = downloader.fetch_metadata(url)          # validates and checks limits first
    emit("download", 0.0, meta["title"])
    video = downloader.download(url, workdir)
    audio = downloader.extract_audio(video, workdir)
    emit("download", 1.0, "done")

    segments = transcriber.transcribe(audio, workdir, meta["duration"], emit, model_size)
    tts_dir = synthesizer.synthesize(segments, voice, workdir, emit)
    dub_raw = mixer.build_dub_track(segments, tts_dir, meta["duration"], workdir, emit)

    out = workdir / "dubbed.mp4"
    mixer.mux(video, dub_raw, out, bg_volume)
    elapsed = time.time() - started
    emit("done", 1.0, f"finished in {elapsed / 60:.1f} min")  # your benchmark number
    return out