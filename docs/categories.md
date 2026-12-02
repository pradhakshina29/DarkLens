# DarkLens: Category List

The CCPA's *Guidelines for Prevention and Regulation of Dark Patterns, 2023* (notified 30 Nov 2023) list 13 specified dark patterns in Annexure 1. DarkLens sorts them into three tiers by how they will be detected.

- **Tier 1, ML + evidence:** the classifier (MuRIL text + XGBoost DOM/visual features) is trained on labelled examples, and the prove-it engine or journey tracker backs each finding with evidence.
- **Tier 2, heuristics:** rule-based checks (keywords, DOM checks). No ML training data needed, but examples are still labelled so the rules can be tested.
- **Out of scope:** not visible in a checkout UI.

## The 13 categories

| # | CCPA category | Label | Tier | What it means (short) | How DarkLens detects it | Seen in Week 1 audit |
|---|---|---|---|---|---|---|
| 1 | False urgency | `false_urgency` | **1** | Fake time pressure or scarcity to rush a purchase | Classifier flags the claim; prove-it engine checks if the timer resets or the stock count never changes | MakeMyTrip: countdown timer on the payment page |
| 2 | Basket sneaking | `basket_sneaking` | **1** | Items, services, charges or donations added at checkout without the user choosing them | Pre-ticked checkbox / auto-added row detection + clean-session test | Swiggy: old ₹362 cancellation fee added to a new cart. MakeMyTrip: add-ons in the total (check if pre-ticked) |
| 3 | Confirm shaming | `confirm_shaming` | **1** | Guilt, fear or shame in the wording to push a choice | Classifier on button / link text | None confirmed (Zomato's emotional tip prompt is borderline, see labelling guide) |
| 4 | Forced action | `forced_action` | 2 | Forcing the user to do something unrelated (sign up, install the app, share data) to complete a purchase | Rules: blocking modals, "download app to continue" | None (Blinkit "use app" banner was skippable) |
| 5 | Subscription trap | `subscription_trap` | 2 | Hard-to-cancel or hidden auto-renew subscriptions, forced card details for "free" trials | Rules: "₹1 for 3 months", auto-renew text near checkout | Zomato: Gold "₹1 for 3 months" upsell at checkout (check auto-renew terms) |
| 6 | Interface interference | `interface_interference` | **1** | Design that hides, downplays or misleads (collapsed bills, merged fees, fake "savings", tiny decline links) | XGBoost on DOM/visual features + classifier on text | Most common pattern: Swiggy, BigBasket, Ajio, Nykaa, Domino's, Amazon, Zepto, Croma, Meesho, Myntra |
| 7 | Bait and switch | `bait_and_switch` | 2 | Advertising one outcome and delivering another | Rules: listing price/item ≠ cart price/item | None seen |
| 8 | Drip pricing | `drip_pricing` | **1** | Price elements not shown upfront, revealed late in the journey | Journey tracker: fee absent on listing, present at cart/checkout + ₹/% increase | 13 of 15 apps. Blinkit surge ₹30, Amazon COD ₹7, BookMyShow convenience ₹92.04, Ajio ₹72 fees on a ₹63 item |
| 9 | Disguised advertisement | `disguised_ad` | 2 | Ads made to look like normal content | Rules: "sponsored"/"ad" markers, promo cards in the bill area | None clearly seen |
| 10 | Nagging | `nagging` | 2 | Repeated, persistent requests or interruptions | Rules: count of repeated prompts across the journey | Zepto "Add ₹34 more for free delivery"; upsells (Swiggy express, Myntra gift wrap, MakeMyTrip delay protection) if repeated |
| 11 | Trick question | `trick_question` | **1** | Confusing or double-negative wording that misleads the user's choice | Classifier on checkbox / consent text | None confirmed (check MakeMyTrip add-on wording) |
| 12 | SaaS billing | — | Out | Recurring charges in software subscriptions | Not visible in a shopping checkout | — |
| 13 | Rogue malware | — | Out | Ransomware / scareware disguised as something else | Not a checkout UI pattern | — |

**Tier 1:** 6 categories · **Tier 2:** 5 · **Out of scope:** 2

## What the Week 1 audit tells us

1. **Drip pricing and interface interference dominate.** Together they cover almost every finding, so the classifier must be strongest on these two, and the dataset should have plenty of fee rows and "hiding" designs.
2. **Hiding is the main trick, not lying.** Merged fee lines (BigBasket, Ajio, Domino's, Nykaa), collapsed bills (Swiggy, Nykaa, BookMyShow) and waived fees shown as "savings" (Amazon, Zepto) are the main problems. Visual/DOM features (collapsed, merged, small text) matter as much as text.
3. **Pre-selected options need a separate check.** Meesho's costlier COD default and MakeMyTrip's add-ons were missed by DarkLens. A checkbox/radio state check is needed for basket sneaking.
4. **Unticked donations are NOT dark patterns.** Zomato and Blinkit donations were opt-in. They should be labelled `none`, and DarkLens should stop counting them as fees.
5. **Follow-ups to check:** MakeMyTrip add-ons (pre-ticked?), Zomato Gold (auto-renew?), Swiggy cancellation fee (was it explained?).

## Source

Central Consumer Protection Authority, *Guidelines for Prevention and Regulation of Dark Patterns, 2023*, Annexure 1 (13 specified dark patterns).
