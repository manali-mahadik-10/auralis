import argparse
from pathlib import Path

from rich.progress import Progress, BarColumn, TextColumn, TimeElapsedColumn

from . import pipeline


def main():
    ap = argparse.ArgumentParser(description="Auralis: dub any YouTube video into English")
    ap.add_argument("url")
    ap.add_argument("--out", default="jobs/run1")
    ap.add_argument("--model", default="small")
    ap.add_argument("--voice", default="en-US-AriaNeural")
    args = ap.parse_args()

    with Progress(TextColumn("{task.description}"), BarColumn(),
                  TextColumn("{task.percentage:>3.0f}%"), TimeElapsedColumn()) as prog:
        tasks = {}

        def emit(stage, frac, msg=""):
            if stage not in tasks:
                tasks[stage] = prog.add_task(stage.ljust(11), total=100)
            prog.update(tasks[stage], completed=frac * 100)
            if stage == "done":
                prog.console.print(f"[green]{msg}[/green]")

        out = pipeline.run(args.url, Path(args.out), emit, args.voice, args.model)
    print(f"Saved: {out}")


if __name__ == "__main__":
    main()