"""Builds web/public/demo from a finished job folder (default: jobs/run2)."""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, ".")
from engine import mixer  # noqa: E402

src = Path(sys.argv[1] if len(sys.argv) > 1 else "jobs/run2")
dst = Path("web/public/demo")
dst.mkdir(parents=True, exist_ok=True)

segs = json.loads((src / "segments.json").read_text(encoding="utf-8"))
total = mixer._duration(src / "source.mp4")
mixer.build_dub_track(segs, src / "tts", total, src, lambda *a: None)  # writes placements.json

for name in ["source.mp4", "dubbed.mp4", "segments.json", "placements.json"]:
    shutil.copy(src / name, dst / name)

rows = []
for name in ["run30", "run120"]:
    f = Path("jobs") / name / "benchmark.json"
    if f.exists():
        rows.append({"name": name, **json.loads(f.read_text(encoding="utf-8"))})
(dst / "benchmarks.json").write_text(json.dumps(rows), encoding="utf-8")
print("Demo files ready:", [p.name for p in dst.iterdir()])