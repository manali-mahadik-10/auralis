import shutil
import sys

ok = True
for tool in ["ffmpeg", "ffprobe", "yt-dlp"]:
    found = shutil.which(tool) is not None
    print(f"{tool}: {'OK' if found else 'MISSING'}")
    ok = ok and found

for module in ["faster_whisper", "edge_tts", "numpy", "rich", "fastapi"]:
    try:
        __import__(module)
        print(f"{module}: OK")
    except ImportError:
        print(f"{module}: MISSING")
        ok = False

print("Python", sys.version.split()[0])
sys.exit(0 if ok else 1)