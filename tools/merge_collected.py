"""Merge every darklens_*.csv that collect mode downloaded into dataset/collected.csv.

Usage (from the repo folder):
    python tools/merge_collected.py                  # reads from your Downloads folder
    python tools/merge_collected.py path/to/folder   # or from another folder

- Rows already in dataset/collected.csv keep their labels (nothing you labelled is lost).
- The same text on the same platform is kept only once.
- Prints a summary: rows per platform, language and suggested label, plus the labelling-guide checks.
"""
import csv
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "dataset" / "collected.csv"
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "Downloads"


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def key(row):
    return (row["platform"], row["text"].strip().lower())


rows, seen, columns = [], set(), None

# 1) Keep what is already in the dataset (with your labels)
if OUT.exists():
    for row in read(OUT):
        columns = columns or list(row.keys())
        if key(row) not in seen:
            seen.add(key(row))
            rows.append(row)
kept = len(rows)

# 2) Add new rows from every collect-mode file
files = sorted(SRC.glob("darklens_*.csv"))
for path in files:
    for row in read(path):
        columns = columns or list(row.keys())
        if key(row) not in seen:
            seen.add(key(row))
            rows.append(row)

if not rows:
    sys.exit(f"No darklens_*.csv files found in {SRC}")

OUT.parent.mkdir(exist_ok=True)
with open(OUT, "w", encoding="utf-8-sig", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)

# 3) Summary
labelled = [r for r in rows if r.get("label")]
print(f"{len(files)} files read from {SRC}")
print(f"dataset/collected.csv: {len(rows)} rows ({kept} kept, {len(rows) - kept} new), {len(labelled)} labelled")
for title, field in [("Platform", "platform"), ("Language", "language"), ("Suggested label", "suggested_label")]:
    print(f"\n{title}:")
    for name, n in Counter(r.get(field, "") for r in rows).most_common():
        print(f"  {name or '(empty)':24} {n}")

if labelled:
    none_share = sum(r["label"] == "none" for r in labelled) / len(labelled)
    print(f"\nChecks on labelled rows: 'none' = {none_share:.0%} (aim >= 40%)")
