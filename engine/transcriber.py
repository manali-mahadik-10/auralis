import json
from pathlib import Path

from faster_whisper import WhisperModel


def transcribe(audio: Path, workdir: Path, duration: float, emit, model_size="small"):
    out = workdir / "segments.json"
    if out.exists():
        return json.loads(out.read_text())

    model = WhisperModel(model_size, compute_type="int8")
    # task="translate" gives English text with timestamps in one pass
    segments, info = model.transcribe(
        str(audio), task="translate", vad_filter=True, beam_size=5
    )
    result = []
    for s in segments:  # generator: streams, so a 2 hour file never sits in RAM
        text = s.text.strip()
        if text:
            result.append({"id": len(result), "start": round(s.start, 2),
                           "end": round(s.end, 2), "text": text})
        emit("transcribe", min(s.end / duration, 1.0), f"language: {info.language}")
    out.write_text(json.dumps(result, ensure_ascii=False))
    return result