// Takes text like "Buy at ₹1,314" and returns 1314.
// Keeps the minus sign: "-₹59" returns -59
function parsePrice(text) {
  const match = text.match(/([-\u2212])?₹\s*([\d,]+(?:\.\d+)?)/);  // minus must touch ₹: "Boneless - ₹209" is not negative

  if (!match) {
    return null; // no number found
  }

  const numberText = match[2].replace(/,/g, ""); // "1,314" → "1314"
  const number = parseFloat(numberText);         // "1314" → 1314

  // Minus touching ₹ ("-₹59"), or the text starts with a minus ("- ₹800" on Myntra).
  // A dash in the middle of a name ("Boneless - ₹209") is not a minus.
  const negative = match[1] || /^\s*[-\u2212]\s*₹/.test(text);
  return negative ? -number : number;
}

// Counts how many ₹ signs a piece of text has
function countRupees(text) {
  return text.split("₹").length - 1;
}

// Climb up from the price element until we reach a box that also has a label.
// Stop if the box gets too big, or if it holds MORE THAN ONE price
// (that means we reached a whole column or section, not a single row).
function findRowText(element, priceText) {
  let current = element;

  for (let level = 0; level < 4; level++) {
    const parent = current.parentElement;
    if (!parent) break;

    const parentText = parent.innerText.trim();

    if (parentText.length > 80) break;        // too big, stop climbing
    if (countRupees(parentText) > 1) break;   // several prices = a column, not a row

    if (parentText !== priceText.trim()) {
      return parentText;                      // found extra words, so this is the row
    }

    current = parent;                         // same text, so go up one more
  }

  return null; // couldn't find a row by climbing
}

// Plan B: if climbing fails, look LEFT of the price on the SAME LINE
// (like your eye does) and take the closest piece of text.
function findLabelOnSameLine(element) {
  const p = element.getBoundingClientRect();
  const middleY = (p.top + p.bottom) / 2;

  let bestText = "";
  let bestDistance = Infinity;

  for (const other of document.querySelectorAll("body *")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(other.tagName)) continue;
    const text = (other.innerText || "").trim();
    if (!text || text.includes("₹") || text.length > 50) continue;

    // only the innermost text box, not a box wrapping several labels
    const childHasText = [...other.children].some(c => (c.innerText || "").trim());
    if (childHasText) continue;

    const r = other.getBoundingClientRect();
    const sameLine = r.top <= middleY && r.bottom >= middleY;
    const onTheLeft = r.right <= p.left + 2;
    if (!sameLine || !onTheLeft) continue;

    const distance = p.left - r.right;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestText = text;
    }
  }

  return bestText;
}

// Words that usually mean "this is a fee or charge"
const FEE_WORDS = ["fee", "charge", "delivery", "handling", "packaging", "platform", "convenience", "tax", "gst", "add on", "add-on",
                   "शुल्क", "डिलीवरी", "कर", "கட்டணம்", "டெலிவரி", "வரி"];

// Words that usually mean "this is the final amount you pay"
const TOTAL_WORDS = ["total amount", "to pay", "grand total", "amount payable", "order total", "you pay",
                     "total due", "net amount", "net payable", "total payable", "amount to pay",
                     "final amount", "bill total", "total",
                     "कुल राशि", "कुल भुगतान", "மொத்தத் தொகை", "செலுத்த வேண்டியது"];

// Words that mean "this is the price of the items, before fees"
const ITEM_WORDS = ["item total", "item", "subtotal", "sub total", "total mrp", "cart total", "bag total",
                    "original price", "selling price",
                    "सबटोटल", "उप-योग", "आइटम", "மொத்தம் (", "பொருள்)", "பொருட்கள்)"];

// "Add items worth ₹449 more for FREE delivery": a nudge to spend more, not part of the bill
const NUDGE = /add (items )?worth|more for free|unlock by adding|shop for .* more/i;

// Words that mean money SAVED, never the total (e.g. "Total savings ₹200")
const SAVING_WORDS = ["save", "saved", "saving"];
// Words that mean "this is NOT a fee": offers, donations, tips, payment methods
const SKIP_WORDS = ["save", "saved", "saving", "offer", "discount", "coupon", "cashback",
                    "donate", "donation", "gold", "membership", "tip",
                    "cash on delivery", "pay on delivery", "cod", "upi", "card", "wallet", "net banking", "emi"];
// True if the text contains any of the words as a WHOLE word.
// "Platform Fee" → yes, "Feeding India" → no.
// Also allows plurals: "fees", "charges", "taxes"
function hasWord(text, words) {
  return words.some(word =>
    /[^\x00-\x7F]/.test(word)
      ? text.includes(word)  // Hindi / Tamil: \b only works for English letters, so just look for the word
      : new RegExp("\\b" + word + "(s|es)?\\b", "i").test(text));
}

// True if the element is actually visible to the user
// (not display:none, not visibility:hidden, not see-through, not zero size)
function isVisible(element) {
  const shown = element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  if (!shown) return false;

  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

// Decides what kind of row this is.
// Order matters: the first match wins.
function classifyRow(rowText, price) {
  const saysFee = hasWord(rowText, ["fee", "charge"]);  // clearly a fee, even if skip words appear

  if (NUDGE.test(rowText)) return "skip";
  if (hasWord(rowText, ["discount"])) return "discount";  // Flipkart shows "Discounts ₹15" without a minus
  if (hasWord(rowText, ITEM_WORDS)) return "items";
  if (hasWord(rowText, TOTAL_WORDS) && !hasWord(rowText, SAVING_WORDS)) return "total";
  if (price !== null && price < 0) return "discount";
  if (hasWord(rowText, SKIP_WORDS) && !saysFee) return "skip";
  if (hasWord(rowText, FEE_WORDS)) return "fee";
  return "other";
}

// The smallest box on the page that contains BOTH elements
function commonBox(a, b) {
  let box = a;
  while (box && !box.contains(b)) {
    box = box.parentElement;
  }
  return box || document.body;
}

// Finds the bill / price-details box: the smallest box that holds the item total AND a final total.
// Without an item total, climb up from the total until the box holds at least 3 prices.
function findBillBox(rows) {
  const itemRows = rows.filter(r => r.kind === "items");
  const totalRows = rows.filter(r => r.kind === "total");
  if (totalRows.length === 0) return document.body;

  if (itemRows.length > 0) {
    const itemEl = itemRows[itemRows.length - 1].element;
    let best = null;
    for (const t of totalRows) {
      const box = commonBox(itemEl, t.element);
      if (!best || box.innerText.length < best.innerText.length) best = box;  // keep the smallest
    }
    return best;
  }

  let box = totalRows[totalRows.length - 1].element;
  for (let level = 0; level < 8 && box.parentElement; level++) {
    box = box.parentElement;
    if (countRupees(box.innerText) >= 3) return box;
  }
  return document.body;
}

// Rounds to 2 decimals: 165.94000000000003 → 165.94
function round2(n) {
  return Math.round(n * 100) / 100;
}

// ===================== JOURNEY TRACKING (Step 9) =====================

// One storage slot per site, so Amazon and Flipkart don't mix: "darklens:amazon.in"
const STORAGE_KEY = "darklens:" + location.hostname.replace(/^www\./, "");

// A remembered price older than this is ignored (you probably started a new purchase)
const MAX_AGE_HOURS = 6;

// Buttons that mean "this is a product page"
const BUY_BUTTON = /add to (cart|bag|basket)|buy now|add to trolley|कार्ट में जोड़ें|अभी खरीदें|கார்ட்டில் சேர்|இப்போது வாங்கு/i;

// Buttons that mean "this is the checkout / payment page"
const CHECKOUT_BUTTON = /place (your )?order|proceed to (buy|checkout|pay)|continue to payment|make payment|^pay\s*₹/i;

// True if the page has a visible button (or button text) matching the pattern
function hasVisibleButton(pattern) {
  for (const el of document.querySelectorAll("button, a, input[type=submit], [role=button], span")) {
    const text = (el.innerText || el.value || "").trim();
    if (text.length < 40 && pattern.test(text) && isVisible(el)) return true;
  }
  return false;
}

// What kind of page is this? Buttons decide first, prices only as a fallback.
function getPageType(rows) {
  if (hasVisibleButton(CHECKOUT_BUTTON)) return "checkout";
  if (hasVisibleButton(BUY_BUTTON)) return "product";
  if (rows.some(r => r.kind === "total")) return "checkout";
  return "other";
}

// The product's selling price = the BIGGEST price near the top of the page,
// ignoring crossed-out prices (those are the MRP, not what you pay)
function findProductPrice(rows) {
  let best = null;
  let bestSize = 0;

  for (const row of rows) {
    if (row.price === null || row.price <= 0) continue;

    const style = getComputedStyle(row.element);
    if (style.textDecorationLine.includes("line-through")) continue;  // crossed-out MRP

    const top = row.element.getBoundingClientRect().top + window.scrollY;
    if (top > 1200) continue;  // too far down: recommendations, not this product

    const size = parseFloat(style.fontSize);
    if (size > bestSize) {
      bestSize = size;
      best = row;
    }
  }
  return best;
}

// Product page → remember the price
function rememberProductPrice(row) {
  if (!chrome.runtime?.id) return;  // extension was reloaded: this old copy can't use storage
  const record = {
    price: row.price,
    title: document.title.slice(0, 80),
    url: location.href,
    time: Date.now()
  };
  chrome.storage.local.set({ [STORAGE_KEY]: record });
  console.log("DarkLens JOURNEY: remembered product price ₹" + row.price + " (" + record.title + ")");
}

// Checkout page → compare with the remembered price
async function compareWithProductPage(total, itemTotal, totalFees) {
  // Fee increase over the items, works even without a product page
  if (itemTotal) {
    const extra = round2(total - itemTotal);
    const pct = round2((extra / itemTotal) * 100);
    console.log("DarkLens JOURNEY: items ₹" + itemTotal + " → you pay ₹" + total + " (+₹" + extra + ", +" + pct + "%)");
  }

  if (!chrome.runtime?.id) return;  // extension was reloaded: this old copy can't use storage
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const product = data[STORAGE_KEY];

  if (!product) {
    console.log("DarkLens JOURNEY: no product page remembered for this site");
    return;
  }

  const ageHours = (Date.now() - product.time) / (1000 * 60 * 60);
  if (ageHours > MAX_AGE_HOURS) {
    console.log("DarkLens JOURNEY: remembered price is " + Math.round(ageHours) + " h old, ignoring it");
    return;
  }

  const extra = round2(total - product.price);
  const pct = round2((extra / product.price) * 100);
  console.log("DarkLens JOURNEY: product page showed ₹" + product.price + " → you pay ₹" + total +
              " (+₹" + extra + ", +" + pct + "%)");

  if (itemTotal && Math.abs(itemTotal - product.price) > 1) {
    console.log("DarkLens JOURNEY: note: item total ₹" + itemTotal + " ≠ product page ₹" + product.price +
                " (more than one item in the cart, or the price changed)");
  }
}


// Show a small box in the bottom-right corner of the page
function showBadge(lines) {
  let badge = document.getElementById("darklens-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "darklens-badge";
    badge.style.cssText =
      "position:fixed; bottom:16px; right:16px; z-index:2147483647;" +
      "background:#1e1e2e; color:#fff; padding:10px 14px; border-radius:10px;" +
      "font:13px/1.5 Arial, sans-serif; box-shadow:0 4px 12px rgba(0,0,0,.3); max-width:280px;";
    document.body.appendChild(badge);
  }
  badge.innerText = lines.join("\n");
}

// Draw a coloured outline around a row on the page
function highlight(element, color) {
  const row = element.parentElement || element;
  row.style.outline = "2px solid " + color;
  row.style.outlineOffset = "2px";
  row.dataset.darklens = "1";   // mark it so we can remove the outline later
}

// Remove all outlines from the last scan
function clearHighlights() {
  for (const el of document.querySelectorAll("[data-darklens]")) {
    el.style.outline = "";
    delete el.dataset.darklens;
  }
}

console.log("DarkLens is running on this page!");

function scanPage() {
  // ---- Pass 1: find every visible price and work out what kind of row it is ----
  const rows = [];  // e.g. { element, rowText: "Platform fee ₹14.99", price: 14.99, kind: "fee" }

  for (const element of document.querySelectorAll("*")) {
    // Skip code blocks: <script> and <style> can contain ₹ inside the page's data
    if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(element.tagName)) continue;
    if (element.closest("#darklens-badge")) continue;  // skip our own badge

    // Skip crossed-out prices (old MRP like ~~₹15~~), they are not what you pay
    const struck = getComputedStyle(element).textDecorationLine.includes("line-through");
    if (struck || element.closest("s, del, strike")) continue;

    const text = element.innerText;
    if (!text || !text.includes("₹")) continue;

    // Only handle the smallest box (no child also has ₹), and only if the user can see it
    const childHasPrice = [...element.children].some(c => (c.innerText || "").includes("₹"));
    if (childHasPrice || !isVisible(element)) continue;

    // Plan A: climb up to the row. Plan B: look left on the same line.
    let rowText = findRowText(element, text);
    if (!rowText) {
      rowText = findLabelOnSameLine(element) + " " + text.trim();
    }

    // If the row has no words (just "₹118"), look left for the label too
    if (!/[a-zA-Z]/.test(rowText)) {
      rowText = findLabelOnSameLine(element) + " " + rowText;
    }
    rowText = rowText.replace(/\s+/g, " ").trim();

    // Some sites put "₹" and "118" in separate boxes, so try the row too
    let price = parsePrice(text) ?? parsePrice(rowText);
    const kind = classifyRow(rowText, price);

    // A discount always lowers the bill, even if the site shows it without a minus sign
    if (kind === "discount" && price > 0) price = -price;

    rows.push({ element, rowText, price, kind });
  }

  // ---- Which page is this? (Step 9) ----
  const pageType = getPageType(rows);
  console.log("DarkLens page type:", pageType);

  if (pageType === "product") {
    const productRow = findProductPrice(rows);
    if (productRow) rememberProductPrice(productRow);
    return;  // a product page has no bill, so stop here
  }

  // ---- Pass 2: keep only rows inside the bill box (Step 7) ----
  const billBox = findBillBox(rows);
  clearHighlights();

  const fees = [];
  const discounts = [];
  const seen = new Set();   // "label|price" of rows already counted (Step 6)
  let total = null;         // if several totals, the LAST one in the bill wins
  let itemTotal = null;

  for (const row of rows) {
    const inBill = billBox.contains(row.element);

    if (!inBill) {
      if (row.kind !== "other") console.log("DarkLens outside bill:", row.rowText, "→", row.price);
      continue;
    }

    // Same label + same amount already counted? Then it's a repeat, not a new fee.
    const key = row.rowText.toLowerCase() + "|" + row.price;
    if ((row.kind === "fee" || row.kind === "discount") && seen.has(key)) {
      console.log("DarkLens duplicate:", row.rowText, "→", row.price);
      continue;
    }
    seen.add(key);

    if (row.kind === "items") {
      itemTotal = row.price;
      console.log("DarkLens ITEMS:", row.rowText, "→", row.price);
    } else if (row.kind === "total") {
      total = row.price;
      highlight(row.element, "#22c55e");  // green = what you pay
      console.log("DarkLens TOTAL:", row.rowText, "→", row.price);
    } else if (row.kind === "discount") {
      discounts.push(row);
      console.log("DarkLens DISCOUNT:", row.rowText, "→", row.price);
    } else if (row.kind === "skip") {
      console.log("DarkLens skipped:", row.rowText, "→", row.price);
    } else if (row.kind === "fee") {
      fees.push(row);
      highlight(row.element, "#ef4444");  // red = fee
      console.log("DarkLens FEE:", row.rowText, "→", row.price);
    } else {
      console.log("DarkLens found:", row.rowText, "→", row.price);
    }
  }

  // ---- Add up and print the summary ----
  const totalFees = round2(fees.reduce((sum, f) => sum + f.price, 0));
  const totalDiscounts = round2(discounts.reduce((sum, d) => sum + d.price, 0));

  console.log("===== DarkLens SUMMARY =====");
  console.log("DarkLens fees found:", fees.length);
  for (const f of fees) console.log("DarkLens  •", f.rowText, "→ ₹" + f.price);
  console.log("DarkLens total fees: ₹" + totalFees);
  console.log("DarkLens discounts found:", discounts.length);
  for (const d of discounts) console.log("DarkLens  •", d.rowText, "→ ₹" + d.price);
  console.log("DarkLens total discounts: ₹" + totalDiscounts);
  console.log("DarkLens item total: " + (itemTotal !== null ? "₹" + itemTotal : "not found on this page"));
  console.log("DarkLens you pay: " + (total !== null ? "₹" + total : "not found on this page"));

  // ---- On-page badge ----
  // No bill on this page (listing page, or the site changed page without reloading)? Remove the old badge.
  // Fees without a total are not a bill (e.g. "Cancellation fee starts at ₹1,500" in fare rules)
  if (total === null) {
    document.getElementById("darklens-badge")?.remove();
  }
  if (total !== null) {
    const lines = [
      "🔍 DarkLens",
      "Fees: " + fees.length + " (₹" + totalFees + ")",
      "You pay: " + (total !== null ? "₹" + total : "?")
    ];
    if (itemTotal && total !== null) {
      const pct = round2(((total - itemTotal) / itemTotal) * 100);
      lines.push("⚠️ " + (pct >= 0 ? "+" : "") + pct + "% over item price (₹" + itemTotal + ")");
    }
    showBadge(lines);
  }

  // ---- Journey (Step 9): compare with the remembered product price ----
  if (pageType === "checkout" && total !== null) {
    compareWithProductPage(total, itemTotal, totalFees);
  }

  // Self-check: items + fees + discounts should equal what you pay
  if (itemTotal !== null && total !== null) {
    const expected = round2(itemTotal + totalFees + totalDiscounts);
    const gap = round2(total - expected);

    if (Math.abs(gap) <= 1) {
      console.log("DarkLens CHECK ✅ " + itemTotal + " + " + totalFees + " + (" + totalDiscounts + ") = " + expected + " matches ₹" + total);
    } else {
      console.log("DarkLens CHECK ❌ expected ₹" + expected + " but page says ₹" + total + " (gap ₹" + gap + "): something was missed or counted twice");
    }
  }
}

// Scan once when the page loads...
setTimeout(scanPage, 3000);

// ...and again 1 second after every click (opening a cart, expanding a section)
document.addEventListener("click", () => setTimeout(scanPage, 1000));