"""Merge every darklens_*.csv that collect mode downloaded into the dataset, then pick what to label.

Usage (from the repo folder):
    python tools/merge_collected.py                  # reads from your Downloads folder
    python tools/merge_collected.py path/to/folder   # or from another folder
    python tools/merge_collected.py --positives-only # to_label.csv = only likely dark patterns

Writes:
- dataset/collected.csv  every unique element (same text on the same site is kept once).
                         Rows already there keep their labels, so nothing you labelled is lost.
- dataset/to_label.csv   a balanced sample to label first (~1,000 rows):
                         every element that looks interesting (a suggested dark pattern, fee rows,
                         checkboxes, radios, timers, banners, totals, Hindi/Tamil/mixed text)
                         plus a random share of plain "none" elements, so the model also
                         learns what is NOT a dark pattern (labelling guide: ~40% none).
Prints a summary per site, language and suggested label.
"""
import csv
import random
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "dataset" / "collected.csv"
TO_LABEL = REPO / "dataset" / "to_label.csv"
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
POSITIVES_ONLY = "--positives-only" in sys.argv
SRC = Path(ARGS[0]) if ARGS else Path.home() / "Downloads"
SAMPLE_SIZE = 1000
random.seed(42)  # same sample every time you run it


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def site_name(row):
    """'in.bookmyshow.com' -> 'bookmyshow', 'www.amazon.in' -> 'amazon' (collect mode took the first part)."""
    host = urlparse(row.get("url", "")).hostname or ""
    parts = [p for p in host.split(".") if p not in ("www", "in", "m", "com", "co")]
    return parts[0] if parts else row.get("platform", "")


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
        row["platform"] = site_name(row)
        if key(row) not in seen:
            seen.add(key(row))
            rows.append(row)

if not rows:
    sys.exit(f"No darklens_*.csv files found in {SRC}")

# 3) Give every row a unique id (files collected in the same minute share id prefixes)
used = set()
for row in rows:
    if not row["id"] or row["id"] in used:
        n = 1
        while f"{row['platform']}_{n:05d}" in used:
            n += 1
        row["id"] = f"{row['platform']}_{n:05d}"
    used.add(row["id"])

OUT.parent.mkdir(exist_ok=True)
with open(OUT, "w", encoding="utf-8-sig", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)

# 4) Balanced sample to label first
INTERESTING_TYPES = {"fee_row", "checkbox", "radio", "timer", "banner"}


def interesting(r):
    return (r.get("suggested_label", "none") != "none"
            or r.get("element_type") in INTERESTING_TYPES
            or r.get("language") in ("hi", "ta", "mixed"))


unlabelled = [r for r in rows if not r.get("label")]
must = [r for r in unlabelled if interesting(r)]
plain = [r for r in unlabelled if not interesting(r)]
random.shuffle(must)
random.shuffle(plain)
must = must[: int(SAMPLE_SIZE * 0.7)]
sample = must + plain[: SAMPLE_SIZE - len(must)]
if POSITIVES_ONLY:  # hunting for dark patterns: skip everything that looks like "none"
    sample = [r for r in unlabelled if r.get("suggested_label", "none") != "none"
              or r.get("preselected") == "yes" or (r.get("kind") == "fee" and r.get("in_bill") == "yes")]
sample.sort(key=lambda r: (r["platform"], r["id"]))

with open(TO_LABEL, "w", encoding="utf-8-sig", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(sample)

# 5) Summary
labelled = [r for r in rows if r.get("label")]
print(f"{len(files)} files read from {SRC}")
print(f"dataset/collected.csv: {len(rows)} rows ({kept} kept, {len(rows) - kept} new), {len(labelled)} labelled")
print(f"dataset/to_label.csv:  {len(sample)} rows picked for labelling")
for title, field, data in [("Site", "platform", rows), ("Language", "language", rows),
                           ("Suggested label (to_label.csv)", "suggested_label", sample)]:
    print(f"\n{title}:")
    for name, n in Counter(r.get(field, "") for r in data).most_common():
        print(f"  {name or '(empty)':24} {n}")

if labelled:
    none_share = sum(r["label"] == "none" for r in labelled) / len(labelled)
    print(f"\nChecks on labelled rows: 'none' = {none_share:.0%} (aim >= 40%)")
