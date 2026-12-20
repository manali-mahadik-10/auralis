import asyncio
from pathlib import Path

import edge_tts


async def _speak(text, voice, path, sem):
    async with sem:
        for attempt in range(3):  # retry with backoff: network is unreliable
            try:
                await edge_tts.Communicate(text, voice).save(str(path))
                return
            except Exception:
                await asyncio.sleep(2 ** attempt)
        raise RuntimeError(f"TTS failed for {path.name}")


async def _run(segments, voice, folder, emit, workers):
    sem = asyncio.Semaphore(workers)  # bounded concurrency
    todo = [s for s in segments if not (folder / f"{s['id']}.mp3").exists()]
    done = len(segments) - len(todo)
    tasks = [asyncio.create_task(
        _speak(s["text"], voice, folder / f"{s['id']}.mp3", sem)) for s in todo]
    for t in asyncio.as_completed(tasks):
        await t
        done += 1
        emit("synthesize", done / len(segments), f"{done}/{len(segments)} lines")


def synthesize(segments, voice, workdir: Path, emit, workers=8):
    folder = workdir / "tts"
    folder.mkdir(exist_ok=True)
    asyncio.run(_run(segments, voice, folder, emit, workers))
    return folder


def synthesize_one(text: str, voice: str, path: Path) -> None:
    """Re-voice a single line. The old clip stays untouched if this fails."""
    tmp = path.with_suffix(".tmp.mp3")
    asyncio.run(_speak(text, voice, tmp, asyncio.Semaphore(1)))
    tmp.replace(path)