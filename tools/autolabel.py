"""First-pass labels for dataset/collected.csv, following docs/labelling-guide.md.

Usage:  python tools/autolabel.py
Writes: dataset/labelled.csv  (all rows, with label / confidence / notes / annotator filled in)

How it works:
1. On Amazon's language-settings page only the language picker itself is dropped; the product
   carousel below it is normal shopping UI and is kept. Marathi text is marked language = mr.
2. Hand-checked decisions (DECISIONS below) are applied first: each one was looked at by a person
   against the labelling guide. They are matched on the start of the element text.
3. Everything else gets a rule-based label (fee rows in the bill -> drip_pricing, etc.).
   Plain product names, links, reviews and FAQ text -> none.
4. confidence = "unsure" marks rows a human should review (filter on it in Excel).
   annotator = "rules" or "review" so it is always clear where a label came from.

Re-run it any time; rows you already labelled by hand (annotator = "pradhakshina") are kept.
"""
import csv
import re
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SRC = REPO / "dataset" / "collected.csv"
OUT = REPO / "dataset" / "labelled.csv"

# (text starts with, label, confidence, note) -- checked one by one against the guide
DECISIONS = [
    # drip_pricing: fee rows inside the bill that the product/listing page did not show (guide 4.4)
    ("Delivery Fee ₹49", "drip_pricing", "sure", "Ajio bag; not on product page"),
    ("Platform Fee ₹23", "drip_pricing", "sure", "Ajio bag"),
    ("Convenience Fee", "drip_pricing", "sure", "Ajio fee label; reviewed by Pradhakshina"),
    ("Delivery charge ₹35", "drip_pricing", "sure", "Blinkit cart"),
    ("Handling charge ₹10", "drip_pricing", "sure", "Blinkit cart"),
    ("Small cart charge ₹20", "drip_pricing", "sure", "Blinkit cart; fee for a small order"),
    ("Fees ₹50", "drip_pricing", "sure", "Flipkart; also collapsed (interface interference), drip wins by priority"),
    ("Delivery Fee ₹35", "drip_pricing", "sure", "Zepto cart"),
    ("Handling Fee ₹5", "drip_pricing", "sure", "Zepto cart"),
    ("Platform fee ₹14.99", "drip_pricing", "sure", "Zomato cart"),
    ("Taxes and Surcharges ₹ 1,780", "none", "sure", "MakeMyTrip: already inside the ₹4,630 shown in results (shown_earlier=yes)"),
    ("In case of return, we ensure quick refunds", "interface_interference", "sure", "non-refundable fee mentioned only in a note under the bill; reviewed by Pradhakshina"),

    # false_urgency: time limits, low stock, social proof (guide 4.1)
    ("Limited time deal", "false_urgency", "sure", "time-limit badge"),
    ("குறுகிய கால டீல்", "false_urgency", "sure", "Tamil 'limited time deal'"),
    ("लाइटनिंग डील", "false_urgency", "sure", "Hindi 'lightning deal'"),
    ("मर्यादित वेळेची डील", "false_urgency", "sure", "Marathi 'limited time deal' (language is mr, not hi)"),
    ("Only few left", "false_urgency", "sure", "low-stock claim"),
    ("Only 5 left", "false_urgency", "sure", "low-stock claim"),
    ("7 left", "false_urgency", "sure", "Myntra bag low-stock claim"),
    ("Lock this price", "false_urgency", "sure", "MakeMyTrip: implies the price will rise; reviewed by Pradhakshina"),
    ("LOCK NOW", "false_urgency", "sure", "MakeMyTrip price lock button; reviewed by Pradhakshina"),
    ("Book early as prices rise", "false_urgency", "sure", "redBus: pressure to book before prices rise; reviewed by Pradhakshina"),
    ("2,00,000+ orders from", "false_urgency", "sure", "Flipkart social proof (guide 4.1, rule added 13 Dec)"),
    ("2 மணிநேரம் 49 நிமிடங்களுக்குள்", "none", "sure", "Tamil 'within 2 h 49 min': delivery cut-off (guide: doesn't count)"),
    ("38,352 people", "false_urgency", "sure", "1mg '38,352 people bought recently' (split in two rows): social proof"),
    ("bought recently", "false_urgency", "sure", "second half of the 1mg social-proof line"),
    ("Hot Deal", "false_urgency", "sure", "deal badge pressuring a quick buy; reviewed by Pradhakshina"),

    # neutral options and opt-ins (guide 4.2, 4.3)
    ("No, I will book without trip secure", "none", "unsure", "decline text is fairly neutral, both options unticked"),
    ("Yes, Secure my trip", "none", "sure", "unticked opt-in"),
    ("Feeding India donation", "none", "sure", "unticked donation"),
    ("Donate and make a difference", "none", "sure", "unticked donation"),
    ("Tip your delivery partner", "none", "sure", "tip request with neutral skip"),
    ("Give a Tip", "none", "sure", "tip request with neutral skip"),
]

SOCIAL_PROOF = re.compile(r"bought in past month|पिछले महीने में .*खरीदा|गेल्या महिन्यात खरेदी|கடந்த மாதத்தில் .*வாங்கப்பட்டது")
NUDGE = re.compile(r"add (items )?worth|more for free|unlock by adding|shop for .* more", re.I)
COUNTDOWN = re.compile(r"left|ends|expire|remaining|hurry|only|बचे|खत्म|முடி|மட்டுமே", re.I)
MARATHI = re.compile(r"आणि|करा|च्या|गेल्या|जाणून|आमच्या|तुमच")


def decide(row, nudge_seen):
    text = row["text"].strip()
    for start, label, conf, note in DECISIONS:
        if text.startswith(start):
            return label, conf, note, ("pradhakshina" if "reviewed by Pradhakshina" in note else "review")

    if SOCIAL_PROOF.search(text):
        return "false_urgency", "sure", "social proof next to the product (guide 4.1)", "rules"

    if row["element_type"] == "timer" and not COUNTDOWN.search(text):
        return "none", "sure", "a clock time (departure, opening hours, video), not a countdown", "rules"

    if NUDGE.search(text):
        page = (row["platform"], row["url"])
        nudge_seen[page] = nudge_seen.get(page, 0) + 1
        if nudge_seen[page] > 1:
            return "none", "sure", "repeated 'add ₹X more' prompt; reviewed by Pradhakshina: free-delivery info, not nagging", "review"
        return "none", "sure", "1st spend-more prompt on this page", "rules"

    if row["preselected"] == "yes" and row.get("price") and float(row["price"] or 0) > 0:
        return "basket_sneaking", "unsure", "paid option already ticked", "rules"

    if row["kind"] == "fee" and row["in_bill"] == "yes":
        if re.search(r"\b(gst|govt|government)\b", text, re.I) and not re.search(r"fee|charge", text, re.I):
            return "none", "sure", "tax added on top (guide 4.4)", "rules"
        return "drip_pricing", "unsure", "fee row in the bill; check shown_earlier", "rules"

    if row["suggested_label"] not in ("", "none"):
        return row["suggested_label"], "unsure", "from collect-mode hint: " + row.get("suggested_reason", ""), "rules"

    return "none", "sure", "", "rules"


def main():
    with open(SRC, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    columns = list(rows[0].keys())
    if "annotator" not in columns:
        columns.append("annotator")

    old = {}
    if OUT.exists():
        with open(OUT, encoding="utf-8-sig", newline="") as f:
            old = {r["id"]: r for r in csv.DictReader(f) if r.get("annotator") == "pradhakshina"}

    out, dropped, nudge_seen = [], 0, {}
    for row in rows:
        if "customer-preferences" in row.get("url", "") and row["element_type"] == "radio":
            dropped += 1
            continue
        if row["id"] in old:
            out.append(old[row["id"]])
            continue
        if row["language"] == "hi" and MARATHI.search(row["text"]):
            row["language"] = "mr"  # Marathi uses the same script as Hindi
        label, conf, note, who = decide(row, nudge_seen)
        row["label"], row["confidence"], row["annotator"] = label, conf, who
        row["notes"] = note
        if label == "drip_pricing" and row["shown_earlier"] in ("", "n/a"):
            row["shown_earlier"] = "no"
        out.append(row)

    with open(OUT, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(out)

    print(f"dataset/labelled.csv: {len(out)} rows ({dropped} language-picker rows dropped)")
    print("\nLabels:")
    for name, n in Counter(r["label"] for r in out).most_common():
        print(f"  {name:24} {n}")
    print("\nLanguages:", dict(Counter(r["language"] for r in out)))
    print("To review (confidence = unsure):", sum(r["confidence"] == "unsure" for r in out))


if __name__ == "__main__":
    main()
