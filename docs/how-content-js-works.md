# How content.js works

`Extensions/content.js` runs on every https page. It finds every ₹ price the user can see, works out what each one is (item total, fee, discount, total), keeps only the rows inside the bill, checks that the bill adds up, and shows the result on the page.

## The big picture

```
page loads ──3 s──► scanPage()
user clicks ──1 s──► scanPage()          (cart opened, quantity changed…)

scanPage()
 ├─ Pass 1: every visible ₹ → { element, rowText, price, kind }
 ├─ getPageType()  → product page?  remember the price, stop
 │                 → checkout page? continue
 ├─ Pass 2: findBillBox() → keep rows inside the bill only
 ├─ add up fees + discounts, print SUMMARY
 ├─ showBadge() + highlight()        (on the page)
 ├─ compareWithProductPage()         (journey: product page → checkout)
 └─ self-check: items + fees + discounts = total?  CHECK ✅ / ❌
```

## 1. Reading prices

| Function | What it does | Example |
|---|---|---|
| `parsePrice(text)` | Finds the first ₹ amount in a piece of text and turns it into a number. Removes commas, keeps a minus sign. | `"Buy at ₹1,314"` → `1314`, `"-₹59"` → `-59` |
| `countRupees(text)` | Counts how many ₹ signs a text has. Used to tell a single row (1 price) from a whole section (many prices). | `"Fee ₹10 Total ₹50"` → `2` |

## 2. Finding the label of a price

A price like `₹14.99` means nothing without its label ("Platform fee").

| Function | What it does | Example |
|---|---|---|
| `findRowText(element, priceText)` | **Plan A.** Climbs up from the price, up to 4 parent boxes, until a box has extra words. Stops if the box gets too long (over 80 characters) or holds more than one ₹, because then it is a whole section, not a row. | `<span>₹14.99</span>` → its parent says `"Platform fee ₹14.99"` |
| `findLabelOnSameLine(element)` | **Plan B.** If climbing fails, looks at all short texts on the same horizontal line, to the left of the price, and picks the closest one, the way your eye reads a bill. | Label and price in different columns → still finds `"Platform fee"` |

## 3. Deciding what a row is

Word lists at the top of the file:
- `FEE_WORDS`: fee, charge, delivery, handling, packaging, platform, convenience, tax, gst
- `TOTAL_WORDS`: to pay, grand total, total amount, you pay, total…
- `ITEM_WORDS`: item total, subtotal, total mrp, bag total, original price (Croma), selling price (Flipkart)…
- `SAVING_WORDS`: save, saved, saving, so "Total savings ₹200" is never the total
- `SKIP_WORDS`: offers, coupons, donations, tips, payment methods (UPI, card, COD…)
- `NUDGE`: "add items worth ₹449 more", "unlock by adding ₹86 more", which push you to spend more and are not part of the bill

| Function | What it does | Example |
|---|---|---|
| `hasWord(text, words)` | True if the text has one of the words as a **whole word**, plurals allowed. | `"Platform Fees"` has "fee" ✅, `"Feeding India"` doesn't ❌ |
| `classifyRow(rowText, price)` | Gives each row a kind. **The first match wins**, in this order: nudge → skip, "discount" → discount, item words → items, total words (but not saving words) → total, negative price → discount, skip words (unless it says fee/charge) → skip, fee words → fee, anything else → other. | `"Platform fee ₹14.99"` → `fee`, `"Discounts ₹15"` → `discount` |

## 4. Finding the bill on the page

| Function | What it does | Example |
|---|---|---|
| `commonBox(a, b)` | Climbs up from `a` until it reaches a box that also contains `b`: the smallest box holding both. | Item total + To pay → the "Bill details" box |
| `findBillBox(rows)` | Finds the bill. If there is an item total: the smallest common box of the item total and a total. If not: climbs up from the total until the box holds at least 3 prices. | On Croma this keeps the ₹29 delivery under the product card **outside** the bill |
| `isVisible(element)` | True only if the user can actually see it: not hidden, not see-through, not zero size. | Hidden prices in Zepto's background → skipped |
| `round2(n)` | Rounds to 2 decimals, to fix JavaScript float errors. | `165.94000000000003` → `165.94` |

## 5. Journey tracking (product page → checkout)

| Name | What it does |
|---|---|
| `STORAGE_KEY` | One storage slot per site, e.g. `darklens:amazon.in`, so Amazon and Flipkart never mix. |
| `MAX_AGE_HOURS` | A remembered price older than 6 hours is ignored (probably a new purchase). |
| `BUY_BUTTON` / `CHECKOUT_BUTTON` | Button texts that mean "product page" (add to cart, buy now) or "checkout" (place order, proceed to pay, pay ₹…). |
| `hasVisibleButton(pattern)` | True if a visible, short button or link matches the pattern. |
| `getPageType(rows)` | Decides the page type. **Buttons first** (checkout, then product), prices only as a fallback: a page with a total is a checkout. |
| `findProductPrice(rows)` | The product's price = the **biggest font** price in the top 1200 px, skipping crossed-out MRP. |
| `rememberProductPrice(row)` | Saves `{ price, title, url, time }` in `chrome.storage.local`. |
| `compareWithProductPage(total, itemTotal, totalFees)` | On checkout: prints "items ₹X → you pay ₹Y (+%)", then reads the remembered product price and prints "product page showed ₹X → you pay ₹Y (+%)". Warns if the item total doesn't match the product price (more items, or the price changed). |

Both storage functions start with `if (!chrome.runtime?.id) return;`. After the extension is reloaded, the old copy in an open tab can't use storage any more, so it stops quietly instead of throwing "Extension context invalidated".

## 6. Showing results on the page

| Function | What it does |
|---|---|
| `showBadge(lines)` | A dark box fixed to the bottom-right corner. Created once (id `darklens-badge`) and only updated on later scans, so clicks never stack several badges. Shows fees, you pay, and the % over the item price. |
| `highlight(element, color)` | Outlines the price's row: **red** = fee, **green** = total. Marks it with `data-darklens` so it can be found again. |
| `clearHighlights()` | Removes all outlines from the last scan before drawing new ones. |

## 7. `scanPage()`: the main function

1. **Pass 1:** looks at every element on the page and skips:
   - `<script>`, `<style>`, `<noscript>` (₹ inside code, not on screen)
   - our own badge (otherwise "Fees: 4 (₹120)" would be read as a price)
   - crossed-out prices (`line-through`, `<s>`, `<del>`): the old MRP, not what you pay
   - boxes whose child also has a ₹ (only the innermost box counts), and invisible boxes

   For each remaining price it finds the row text (Plan A, then Plan B), parses the price, classifies the row, and makes discounts negative even if the site shows no minus sign (Flipkart).
2. **Page type:** product page → remember the price and stop.
3. **Pass 2:** finds the bill box, clears old outlines, then goes through the rows:
   - outside the bill → print and ignore
   - the same label and price twice → duplicate, ignore
   - items / total / discount / skip / fee → stored and printed. If there are several totals, the **last** one wins.
4. **Summary:** adds up fees and discounts and prints everything.
5. **Badge**, then the **journey** comparison.
6. **Self-check:** `itemTotal + fees + discounts` should equal the total (±₹1). ✅ means every rupee is explained; ❌ means a row was missed or counted twice.

The last two lines start it all: scan 3 s after the page loads (sites load prices late) and 1 s after every click.

## Verified on (13 Dec 2026)

| Site | Check |
|---|---|
| Zomato | ✅ 228.57 + 120.32 = 348.89 (+52.64%) |
| Zepto | ✅ 13 + 40 = 53 (+307.69%) |
| Croma | ✅ 1474 + 0 = 1474 |
| Flipkart | ✅ 120 + 50 − 15 = 155 (+29.17%) |
