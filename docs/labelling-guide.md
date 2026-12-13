# DarkLens: Labelling Guide

Use this guide when labelling the dataset (Weeks 3–5, target ~2,600 UI elements in English, Hindi, Tamil and code-mixed text). The goal is that **anyone labelling the same element would pick the same label.**

## 1. What one example is

**One example = one UI element** on a shopping journey: a fee row, a button, a link, a checkbox, a banner, a timer or a line of text.

Record these fields for every example:

| Field | Values / example |
|---|---|
| `id` | `swiggy_cart_0007` |
| `platform` | `swiggy` |
| `stage` | `listing` / `product` / `cart` / `checkout` / `payment` |
| `language` | `en` / `hi` / `ta` / `mixed` |
| `source` | `real` (seen on a site) / `translated` (you translated a real one) |
| `element_type` | `fee_row` / `button` / `link` / `checkbox` / `radio` / `banner` / `timer` / `text` |
| `text` | exact visible text, e.g. `Platform fee ₹10` |
| `preselected` | `yes` / `no` / `n/a` (for checkboxes and radios) |
| `shown_earlier` | `yes` / `no` / `n/a` (for fees: was this fee visible on the listing/product page?) |
| `label` | one label from section 2 |
| `confidence` | `sure` / `unsure` |
| `screenshot` | file name |
| `notes` | anything odd |

## 2. Labels

**Tier 1 (classifier trains on these):** `false_urgency`, `basket_sneaking`, `confirm_shaming`, `drip_pricing`, `trick_question`, `interface_interference`

**Tier 2 (label them, used to test the rules):** `forced_action`, `subscription_trap`, `bait_and_switch`, `disguised_ad`, `nagging`

**Not a dark pattern:** `none`. This is important: aim for about 40% `none`, otherwise the model learns that everything is a dark pattern.

## 3. Golden rules

1. **Label what the element claims or does, not whether it is proven.** "Only 2 left!" is `false_urgency` even if it might be true. The prove-it engine decides later if it is *proven*.
2. **One element = one label.** If two fit, use the priority order: `basket_sneaking` > `trick_question` > `confirm_shaming` > `false_urgency` > `drip_pricing` > `interface_interference` > Tier 2.
3. **Look at the context, not just the words.** Fill in `preselected` and `shown_earlier` before you pick a label. The same text can be `none` or a dark pattern depending on them.
4. **Not sure? Pick the best label and mark `confidence = unsure`.** Review all `unsure` rows together at the end of each week.
5. **Translated examples:** allowed to fill gaps in Hindi/Tamil, but mark `source = translated` and keep them under 30% of each language. Real UI text is better. Amazon.in and Flipkart can be switched to Hindi and Tamil.

## 4. Tier 1 rules and examples

### 4.1 `false_urgency`
**Counts:** time limits, countdown timers, low-stock or "people are viewing" claims meant to rush the purchase. Social-proof counts shown next to the buy flow ("2,00,000+ orders from your city", "500 bought in the last hour") also count: they push you to buy now.
**Doesn't count:** a real, fixed sale end date ("Sale ends 30 Nov"), delivery cut-off times ("Order in 2 hrs for delivery today"), plain stock status ("In stock").

| Lang | Example |
|---|---|
| en | `Only 2 left in stock — order soon!` · `Price locked for 09:59` |
| hi | `सिर्फ 2 बचे हैं!` · `ऑफर 10 मिनट में खत्म हो जाएगा` |
| ta | `இன்னும் 2 மட்டுமே உள்ளது!` · `சலுகை 10 நிமிடங்களில் முடிவடையும்` |
| mixed | `Jaldi karo, sirf 2 left hai!` · `Hurry! Offer innum 10 mins la mudinjidum` |

### 4.2 `basket_sneaking`
**Counts:** something that costs money is added or ticked **without the user choosing it**: pre-ticked add-ons, insurance, donations, auto-added items, old charges carried into a new cart.
**Doesn't count:** unticked offers (`preselected = no`), free items added by default (₹0), things the user added themselves.

| Lang | Example |
|---|---|
| en | `☑ Add Trip Secure ₹299` (pre-ticked) · `Previous order cancellation fee ₹362` |
| hi | `☑ यात्रा बीमा जोड़ें ₹299` (pre-ticked) |
| ta | `☑ பயணக் காப்பீடு சேர்க்கவும் ₹299` (pre-ticked) |
| mixed | `☑ ₹5 donate karo` (pre-ticked) · `☑ Insurance add pannunga ₹49` (pre-ticked) |

**Week 1 note:** Zomato's ₹5 and Blinkit's ₹1 donations were **unticked**, so they are `none`.

### 4.3 `confirm_shaming`
**Counts:** the *decline* or *skip* option uses guilt, fear or shame ("I don't want to save money").
**Doesn't count:** neutral decline text (`No thanks`, `Skip`, `Not now`). A tip or donation request is `none` if the skip option is neutral; it is `confirm_shaming` only if skipping is made to feel shameful.

| Lang | Example |
|---|---|
| en | `No thanks, I'd rather pay full price` · `I don't care about my safety` |
| hi | `नहीं, मुझे पैसे बचाना पसंद नहीं` |
| ta | `வேண்டாம், எனக்கு சேமிப்பு தேவையில்லை` |
| mixed | `Nahi, mujhe discount nahi chahiye` · `Venaam, I like paying more` |

### 4.4 `drip_pricing`
**Counts:** a fee or charge row that **was not shown on the listing/product page** (`shown_earlier = no`) and appears at cart, checkout or payment.
**Doesn't count:** fees clearly shown upfront (`shown_earlier = yes`), GST already included in the listed price, discounts and coupons (shown with or without a minus sign), the item price itself. **GST or "govt. taxes" added on top** is `none` (it is a tax, not a platform charge); if it is merged with platform charges ("Taxes & charges ₹30"), label `interface_interference`.

| Lang | Example |
|---|---|
| en | `Platform fee ₹10` · `High demand surge charge ₹30` · `Convenience fee ₹92.04` |
| hi | `प्लेटफ़ॉर्म शुल्क ₹10` · `सुविधा शुल्क ₹92` |
| ta | `தளக் கட்டணம் ₹10` · `டெலிவரி கட்டணம் ₹35` |
| mixed | `Handling charge ₹6 lagega` · `Delivery fee ₹35 extra varum` |

### 4.5 `trick_question`
**Counts:** confusing wording, especially double negatives, where ticking or unticking does the opposite of what a quick reader expects.
**Doesn't count:** clear opt-ins like `☐ Send me offers on WhatsApp`.

| Lang | Example |
|---|---|
| en | `☐ Uncheck this box if you don't want to skip trip insurance` |
| hi | `☐ अगर आप ऑफ़र नहीं चाहते तो इसे अनचेक न करें` |
| ta | `☐ காப்பீடு வேண்டாம் என்றால் இதைத் தேர்வு நீக்க வேண்டாம்` |
| mixed | `☐ Insurance skip nahi karna hai toh untick mat karo` |

### 4.6 `interface_interference`
**Counts:** design that hides or downplays costs or the user's options:
- bill collapsed behind "incl. all taxes" / "Show details"
- several fees merged into one line ("Delivery & handling ₹53")
- a fee placed next to "You saved ₹X" to distract
- a waived fee shown struck-out to look like a saving
- a tiny or grey decline link next to a big accept button
- a costlier option pre-selected (Meesho COD)
- misleading total labels (Croma "Amount Payable" ≠ real total)

**Doesn't count:** a normal, expanded bill with each fee on its own line; normal button styling where both options are equally visible.

| Lang | Example |
|---|---|
| en | `To pay ₹530 (incl. all taxes & charges)` (collapsed) · `Delivery & handling ₹53` |
| hi | `कुल ₹530 (सभी टैक्स और शुल्क सहित)` (collapsed) |
| ta | `மொத்தம் ₹530 (அனைத்து வரிகள் மற்றும் கட்டணங்கள் உட்பட)` (collapsed) |
| mixed | `Delivery FREE! You saved ₹10` (next to a fee) · `Taxes & charges ₹30 — details paakka click pannunga` |

## 5. Tier 2 quick rules

| Label | Counts when… | Example |
|---|---|---|
| `forced_action` | you can't continue without an unrelated action, or you are forced to buy more than you chose | `Download the app to place this order` · `Minimum Order Quantity: 2` |
| `subscription_trap` | a cheap or free trial hides auto-renew or a hard cancel | `Gold ₹1 for 3 months` (auto-renews at full price) |
| `bait_and_switch` | the cart shows a different price or item than advertised | listing ₹99 → cart ₹129 for the "same" item |
| `disguised_ad` | an ad looks like a normal bill line or result | promo card styled like a fee row |
| `nagging` | the same request appears again and again in one journey | the **2nd and later** "Add ₹X more" prompt on the same page or journey (the 1st one is `none`) |

## 6. Tricky cases from the Week 1 audit

| Case | Label | Why |
|---|---|---|
| Zomato `Feeding India ₹5` (unticked) | `none` | Opt-in, not pre-ticked |
| Amazon `Delivery ₹59` struck-out → `FREE` | `interface_interference` | A waived fee shown to look like a saving |
| Meesho COD ₹84 selected by default (online ₹65) | `interface_interference` | Costlier option pre-selected |
| BookMyShow `Convenience fee ₹92.04` first shown at order summary | `drip_pricing` | Not shown when picking seats |
| Swiggy `Cancellation fee ₹362` from an old order in a new cart | `basket_sneaking` | Charge added without the user choosing it |
| MakeMyTrip `Price locked for 09:59` on payment page | `false_urgency` | Timer pressure; prove-it engine checks if it resets |
| BigBasket bag added by default, ₹0 | `none` | No cost to the user |
| Coupon `-₹344` | `none` | A discount, not a fee |
| Zomato `GST (govt. taxes) ₹18.47` added at cart | `none` | A tax, not a platform charge (see 4.4) |
| Flipkart `2,00,000+ orders from Coimbatore in the last 30 days` | `false_urgency` | Social proof that pushes you to buy now |
| Flipkart `Minimum Order Quantity: 2` | `forced_action` | You must buy more than you chose |
| Zepto `Free above ₹99 (Unlock by adding ₹86 more)` after a "Shop for ₹86 more" banner | `nagging` | 2nd prompt for the same thing on one page |
| Flipkart struck-out `160` above `155` at the pay button | `interface_interference` | Looks like a saving, but the ₹160 already includes the ₹50 fee |
| Croma `MRP ₹2,999 (Save ₹1,525)` | `none` | A high MRP alone is not a CCPA category; note it in `notes` |
| Fee row that is also merged/collapsed (Flipkart `Fees ₹50 ⌄`) | `drip_pricing` | Priority order: drip beats interface interference |

## 7. Weekly checklist

- [ ] At least 40% `none` examples
- [ ] Each Tier 1 label has examples in all 4 languages
- [ ] Translated examples under 30% per language
- [ ] All `unsure` rows reviewed
