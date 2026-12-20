import json
import subprocess
from pathlib import Path

from faster_whisper import WhisperModel

CHUNK_SEC = 600  # 10 min: small RAM use, and a checkpoint after every chunk


def _cut(audio: Path, start: float, out: Path):
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-t", str(CHUNK_SEC),
         "-i", str(audio), "-c:a", "pcm_s16le", str(out)],
        check=True, timeout=300,
    )


def transcribe(audio: Path, workdir: Path, duration: float, emit, model_size="small"):
    out = workdir / "segments.json"
    if out.exists():
        return json.loads(out.read_text(encoding="utf-8"))

    chunks = workdir / "chunks"
    chunks.mkdir(exist_ok=True)
    model = WhisperModel(model_size, compute_type="int8")
    n_chunks = int(-(-duration // CHUNK_SEC))  # ceiling division
    result = []

    for i in range(n_chunks):
        offset = i * CHUNK_SEC
        ckpt = chunks / f"{i:04d}.json"
        if ckpt.exists():  # resume: this chunk is already done
            part = json.loads(ckpt.read_text(encoding="utf-8"))
        else:
            wav = chunks / f"{i:04d}.wav"
            _cut(audio, offset, wav)
            # task="translate" gives English text with timestamps in one pass
            segments, _ = model.transcribe(
                str(wav), task="translate", vad_filter=True, beam_size=5,
                condition_on_previous_text=False,  # stops repetition loops
            )
            part = [{"start": round(s.start + offset, 2),
                     "end": round(s.end + offset, 2),
                     "text": s.text.strip()}
                    for s in segments if s.text.strip()]
            ckpt.write_text(json.dumps(part, ensure_ascii=False), encoding="utf-8")
            wav.unlink()
        result.extend(part)
        emit("transcribe", (i + 1) / n_chunks, f"chunk {i + 1}/{n_chunks}")

    for n, seg in enumerate(result):
        seg["id"] = n
    out.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result