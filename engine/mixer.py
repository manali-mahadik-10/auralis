import json
import subprocess
from pathlib import Path

import numpy as np

SR = 24000
MAX_TEMPO = 1.4  # faster than this sounds unnatural


def _duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True, timeout=30).stdout
    return float(out.strip())


def _decode(path: Path, tempo: float) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-filter:a", f"atempo={tempo:.3f}",
         "-ar", str(SR), "-ac", "1", "-f", "s16le", "-"],
        capture_output=True, check=True, timeout=60).stdout
    return np.frombuffer(raw, dtype=np.int16)


def compute_tempo(clip_sec: float, room_sec: float) -> float:
    """Speed-up factor: 1.0 if the clip fits, otherwise capped at MAX_TEMPO."""
    return min(MAX_TEMPO, max(1.0, clip_sec / room_sec))


def build_dub_track(segments, tts_dir: Path, total_sec: float, workdir: Path, emit) -> Path:
    raw_path = workdir / "dub.raw"
    # disk-backed array: RAM stays flat no matter how long the video is
    track = np.memmap(raw_path, dtype=np.int16, mode="w+", shape=(int(total_sec * SR),))
    placements = []
    for i, seg in enumerate(segments):
        clip_path = tts_dir / f"{seg['id']}.mp3"
        nxt = segments[i + 1]["start"] if i + 1 < len(segments) else total_sec
        room = max(nxt - seg["start"], 0.3)       # time available before the next line
        tempo = compute_tempo(_duration(clip_path), room)
        audio = _decode(clip_path, tempo)
        begin = int(seg["start"] * SR)
        end = min(begin + len(audio), int(nxt * SR), len(track))  # never overlap next line
        if end > begin:
            track[begin:end] = audio[: end - begin]
            placements.append({"id": seg["id"], "tempo": round(tempo, 3),
                               "start": seg["start"], "end": round(end / SR, 2)})
        emit("mix", (i + 1) / len(segments), f"placed {i + 1}/{len(segments)}")
    track.flush()
    (workdir / "placements.json").write_text(json.dumps(placements), encoding="utf-8")
    return raw_path


def mux(video: Path, dub_raw: Path, out: Path, original_audio_volume: float = 0.0):
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(video),
           "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", str(dub_raw)]
    if original_audio_volume > 0:
        cmd += ["-filter_complex",
                f"[0:a]volume={original_audio_volume}[bg];[1:a][bg]amix=inputs=2:duration=first[a]",
                "-map", "0:v", "-map", "[a]"]
    else:
        cmd += ["-map", "0:v", "-map", "1:a"]
    cmd += ["-c:v", "copy", "-c:a", "aac", "-shortest", str(out)]  # video is NOT re-encoded
    subprocess.run(cmd, check=True, timeout=3600)