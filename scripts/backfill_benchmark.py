"""Usage: python scripts/backfill_benchmark.py jobs\\run120 model=base download=204 transcribe=1846 synthesize=491 mix=699 total=3486"""
import json
import subprocess
import sys
from pathlib import Path

folder = Path(sys.argv[1])
data: dict = {}
for pair in sys.argv[2:]:
    key, _, value = pair.partition("=")
    data[key] = value if key == "model" else float(value)

out = subprocess.run(
    ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
     str(folder / "source.mp4")],
    capture_output=True, text=True, check=True).stdout
data["video_seconds"] = round(float(out.strip()), 1)
(folder / "benchmark.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
print(data)