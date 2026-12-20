import json
import sys

for s in json.load(open(sys.argv[1], encoding="utf-8")):
    print(f"{s['start']:7.1f}  {s['text']}")