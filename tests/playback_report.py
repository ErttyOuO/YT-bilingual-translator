"""Check continuous playback samples from youtube-playback.py (no transcripts)."""
import json
from pathlib import Path
import statistics
import sys


def summarize(samples, seconds=310):
    rows = [r for r in samples if r["phase"] == 2 and not r["ad"]]
    if not rows:
        return {"failures": ["no playback"]}
    end = samples[-1]
    # Phase 2's first sample is taken immediately after requesting AI.
    active = rows[1:]
    paired = list(zip(rows, rows[1:]))
    starts = [b["lead"] for a, b in paired if b["cached"] > a["cached"]]
    earlier = next((r for r in reversed(rows) if r["elapsed"] <= seconds - 60), rows[0])
    late = [r for r in active if r["elapsed"] > seconds - 60]
    checks = {
        "initial CC": any(r["phase"] == 1 and r.get("cc") == "true" and not r["ai"] for r in samples),
        "CC during AI": all(r.get("cc") == "false" and r["ai"] for r in active),
        "CC restoration": end["phase"] == 4 and end.get("cc") == "true" and not end["ai"],
        "duration": end["elapsed"] >= seconds,
        "player errors": not any(r.get("err") for r in samples),
        "recovery": not end["retries"],
        "playback": all(not r["paused"] and r["vis"] == "visible" for r in rows),
        "continuity": all(0 < b["pos"] - a["pos"] < 5 for a, b in paired),
        "translation": end["trans"] > earlier["trans"] and any(r["visible"] for r in late),
        "prebuffer": end["cached"] > earlier["cached"] and end["shown"] > earlier["shown"]
                     and any(r["lead"] > 0 and r["cached"] > earlier["cached"] for r in late),
    }
    return {
        "seconds": round(end["elapsed"], 2),
        "CC_off_samples": sum(r.get("cc") == "false" for r in active),
        "translation_renders": end["trans"],
        "prepared": end["cached"], "shown": end["shown"],
        "prepared_last_min": end["cached"] - earlier["cached"],
        "shown_last_min": end["shown"] - earlier["shown"],
        "median_lead": round(statistics.median(starts), 2) if starts else None,
        "max_incoming_lead": round(end.get("ahead", 0), 2),
        "peak_queue": end.get("peak"), "retries": end["retries"],
        "failures": [k for k, ok in checks.items() if not ok],
    }


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("logs", nargs="+")
    parser.add_argument("--seconds", type=int, default=310)
    args = parser.parse_args()
    failed = False
    for name in args.logs:
        lines = Path(name).read_text(encoding="utf-8-sig").splitlines()
        rows = [json.loads(line.split(" ", 1)[1]) for line in lines if ' {"' in line and line[0].isdigit()]
        report = summarize(rows, args.seconds)
        print(name, json.dumps(report))
        failed |= bool(report["failures"])
    sys.exit(int(failed))

