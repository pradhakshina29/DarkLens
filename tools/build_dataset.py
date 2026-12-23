"""Join every labelled file into one training set and one test set.

Usage:  python tools/build_dataset.py      (needs internet the first time)

Reads
- dataset/labelled.csv, labels_test.csv   your collected rows
- dataset/targeted.csv                    dark patterns collected on purpose (23 Dec) + Week 1 audit fees
- dataset/translated.csv                  Hindi/Tamil/mixed translations (only for training)
- public English data, downloaded to dataset/external/ (only for training, not committed to git):
    Mathur et al. 2019, "Dark Patterns at Scale" (GPL-3.0)   github.com/aruneshmathur/dark-patterns
    Yada et al. 2022, "Dark patterns in e-commerce" (Apache-2.0)  github.com/yamanalab/ec-darkpattern
Writes  dataset/final/train.csv and dataset/final/test.csv

Rules that keep the F1 score honest
1. The test set holds only REAL rows from Indian-market sites. No public data, no translations.
2. Texts that differ only in numbers ("2 left" / "5 left") always stay on the same side of the split.
"""
import csv
import random
import re
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "dataset"
EXT, FINAL = DATA / "external", DATA / "final"
MATHUR = "https://raw.githubusercontent.com/aruneshmathur/dark-patterns/master/data/final-dark-patterns/dark-patterns.csv"
YADA = "https://raw.githubusercontent.com/yamanalab/ec-darkpattern/master/dataset/dataset.tsv"
OUT_COLUMNS = ["id", "text", "label", "language", "source", "platform", "stage", "element_type",
               "preselected", "shown_earlier", "in_bill", "price", "font_size", "font_weight", "confidence"]
TEST_SHARE = 0.6       # share of real dark-pattern groups kept for testing (public data covers training)
NONE_TRAIN, NONE_TEST = 1500, 400
random.seed(42)

# Mathur's pattern types -> DarkLens labels (types that do not match a label are left out)
TYPE_TO_LABEL = {
    "Low-stock Message": "false_urgency", "High-demand Message": "false_urgency",
    "Countdown Timer": "false_urgency", "Limited-time Message": "false_urgency",
    "Activity Notification": "false_urgency",
    "Confirmshaming": "confirm_shaming", "Trick Questions": "trick_question",
}
NOT_A_TRICK = {"login/register", "want free shipping?", "i already have this item. do not add this to cart"}


def read(path, delimiter=","):
    with open(path, encoding="utf-8-sig", errors="replace", newline="") as f:
        return list(csv.DictReader(f, delimiter=delimiter))


def download(url, name):
    path = EXT / name
    if not path.exists():
        EXT.mkdir(parents=True, exist_ok=True)
        print("Downloading", name)
        urllib.request.urlretrieve(url, path)
    return path


def clean(text):
    return re.sub(r"\s+", " ", text or "").strip()


def template(text):
    """'Only 2 left' and 'Only 5 left' -> 'only # left', so near-copies can be kept together."""
    text = re.sub(r"\d[\d,.:]*", "#", clean(text).lower())
    return re.sub(r"\b(hrs?|mins?)\b", "time", text)


def public_rows():
    rows = []
    for i, r in enumerate(read(download(MATHUR, "mathur.csv"))):
        text, label = clean(r["Pattern String"]), TYPE_TO_LABEL.get(r["Pattern Type"])
        if not text or not label or len(text) > 200 or text.lower() in NOT_A_TRICK:
            continue
        if "shipping" in r["Comment"].lower() and r["Pattern Type"] == "Countdown Timer":
            continue  # delivery cut-off times don't count (guide 4.1)
        rows.append({"id": f"mathur_{i:04d}", "text": text, "label": label})
    for i, r in enumerate(read(download(YADA, "yada.tsv"), "\t")):
        if r["label"] == "0" and 2 < len(clean(r["text"])) <= 200:
            rows.append({"id": f"yada_{i:04d}", "text": clean(r["text"]), "label": "none"})
    for r in rows:
        r.update(language="en", source="public", platform="public", confidence="sure")
    return rows


def unique(rows, key):
    seen, out = set(), []
    for r in rows:
        if key(r) not in seen:
            seen.add(key(r))
            out.append(r)
    return out


def main():
    real = []
    # reviewed files first, so their label wins if the same text appears twice
    for name in ("targeted.csv", "labels_test.csv", "labelled.csv"):
        real += [r for r in read(DATA / name) if r["label"] and clean(r["text"])]
    real = unique(real, lambda r: (r["platform"], clean(r["text"]).lower()))
    translated = read(DATA / "translated.csv")

    # Split real rows by template, one label at a time
    groups = defaultdict(list)
    for r in real:
        groups[template(r["text"])].append(r)
    by_label = defaultdict(list)
    for key, rows in groups.items():
        by_label[Counter(r["label"] for r in rows).most_common(1)[0][0]].append(rows)
    train, test = [], []
    for label, group_list in sorted(by_label.items()):
        random.shuffle(group_list)
        if label == "none":
            flat_test, flat_train = [], []
            for rows in group_list:
                (flat_test if len(flat_test) < NONE_TEST else flat_train).extend(rows)
            test += flat_test
            # Hindi/Tamil/mixed rows are rare, so keep them all; fill up with English
            rare = [r for r in flat_train if r["language"] != "en"]
            english = [r for r in flat_train if r["language"] == "en"]
            train += rare + english[: max(0, NONE_TRAIN - len(rare))]
        else:
            cut = round(len(group_list) * TEST_SHARE)
            test += [r for rows in group_list[:cut] for r in rows]
            train += [r for rows in group_list[cut:] for r in rows]

    # Extra training data must not repeat a test template
    test_templates = {template(r["text"]) for r in test}
    extra = [r for r in translated + unique(public_rows(), lambda r: r["text"].lower())
             if template(r["text"]) not in test_templates]
    train += extra
    random.shuffle(train)

    FINAL.mkdir(parents=True, exist_ok=True)
    for name, rows in (("train", train), ("test", test)):
        with open(FINAL / f"{name}.csv", "w", encoding="utf-8-sig", newline="") as f:
            writer = csv.DictWriter(f, OUT_COLUMNS, extrasaction="ignore", restval="")
            writer.writeheader()
            writer.writerows({**r, "text": clean(r["text"])} for r in rows)

    # Summary
    print(f"\nreal rows: {len(real)}   train: {len(train)}   test: {len(test)} (real rows only)\n")
    count = lambda rows, **want: sum(all(r.get(k) == v for k, v in want.items()) for r in rows)
    labels = sorted({r["label"] for r in train + test}, key=lambda l: -count(train, label=l))
    print(f"{'label':24}{'train':>7}{'  real':>7}{'public':>8}{'transl':>8}{'test':>7}")
    for l in labels:
        print(f"{l:24}{count(train, label=l):7}{count(train, label=l, source='real'):7}"
              f"{count(train, label=l, source='public'):8}{count(train, label=l, source='translated'):8}{count(test, label=l):7}")
    print("\nTranslated share (guide: under 30%)")
    for lang in ("hi", "ta", "mixed"):
        t, r = count(translated, language=lang), count(real, language=lang)
        print(f"  {lang:6} {t:3} translated / {r:3} real = {t / (t + r):.0%}")
    none = count(train, label="none") / len(train)
    print(f"\n'none' share of train: {none:.0%}")


if __name__ == "__main__":
    main()
