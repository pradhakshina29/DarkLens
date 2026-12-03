// Takes text like "Buy at ₹1,314" and returns 1314.
// Keeps the minus sign: "-₹59" returns -59
function parsePrice(text) {
  const match = text.match(/([-\u2212])?\s*₹\s*([\d,]+(?:\.\d+)?)/);

  if (!match) {
    return null; // no number found
  }

  const numberText = match[2].replace(/,/g, ""); // "1,314" → "1314"
  const number = parseFloat(numberText);         // "1314" → 1314

  return match[1] ? -number : number;            // minus sign found → make it negative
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
const FEE_WORDS = ["fee", "charge", "delivery", "handling", "packaging", "platform", "convenience", "tax", "gst"];

// Words that usually mean "this is the final amount you pay"
const TOTAL_WORDS = ["total amount", "to pay", "grand total", "amount payable", "order total", "you pay",
                     "total due", "net amount", "net payable", "total payable", "amount to pay",
                     "final amount", "bill total", "total"];

// Words that mean "this is the price of the items, before fees"
const ITEM_WORDS = ["item total", "item", "subtotal", "sub total", "total mrp", "cart total", "bag total"];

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
  return words.some(word => new RegExp("\\b" + word + "(s|es)?\\b", "i").test(text));
}

// True if the element is actually visible to the user
// (not display:none, not visibility:hidden, not see-through, not zero size)
function isVisible(element) {
  const shown = element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  if (!shown) return false;

  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

console.log("DarkLens is running on this page!");

function scanPage() {
  const allElements = document.querySelectorAll("*");

  // Places to store what we find
  const fees = [];       // list of fees we find, e.g. { label: "Platform Fee ₹10", price: 10 }
  const discounts = [];  // money taken OFF, e.g. { label: "Free Delivery -₹40", price: -40 }
  let total = null;      // the final amount. If several rows match, the LAST one wins
  let itemTotal = null;  // price of the items before fees

  for (const element of allElements) {
    // Skip code blocks: <script> and <style> can contain ₹ inside the page's data
    if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(element.tagName)) continue;

    const text = element.innerText;

    if (text && text.includes("₹")) {

      // Does any child of this element ALSO contain ₹?
      let childHasPrice = false;
      for (const child of element.children) {
        if (child.innerText && child.innerText.includes("₹")) {
          childHasPrice = true;
        }
      }

      // Only handle the smallest box, and only if the user can see it
      if (!childHasPrice && isVisible(element)) {
        // Plan A: climb up to the row. Plan B: look left on the same line.
        let rowText = findRowText(element, text);
        if (!rowText) {
          rowText = findLabelOnSameLine(element) + " " + text.trim();
        }

        // If the row has no words (just "₹118"), look left for the label too
        if (!/[a-zA-Z]/.test(rowText)) {
          rowText = findLabelOnSameLine(element) + " " + rowText;
        }

        // Some sites put "₹" and "118" in separate boxes, so try the row too
        const price = parsePrice(text) ?? parsePrice(rowText);

        // Is this row the total, a discount, something to skip, a fee, or something else?
        const isItems = hasWord(rowText, ITEM_WORDS);
        const isTotal = hasWord(rowText, TOTAL_WORDS) && !hasWord(rowText, SAVING_WORDS);
        const saysFee = hasWord(rowText, ["fee", "charge"]);  // clearly a fee, even if skip words appear
        const isSkip = hasWord(rowText, SKIP_WORDS) && !saysFee;
        const isFee = hasWord(rowText, FEE_WORDS);

        if (isItems) {
          itemTotal = price;
          console.log("DarkLens ITEMS:", rowText, "→", price);
        } else if (isTotal) {
          total = price;
          console.log("DarkLens TOTAL:", rowText, "→", price);
        } else if (price !== null && price < 0) {
          discounts.push({ label: rowText, price: price });
          console.log("DarkLens DISCOUNT:", rowText, "→", price);
        } else if (isSkip) {
          console.log("DarkLens skipped:", rowText, "→", price);
        } else if (isFee) {
          fees.push({ label: rowText, price: price });
          console.log("DarkLens FEE:", rowText, "→", price);
        } else {
          console.log("DarkLens found:", rowText, "→", price);
        }
      }
    }
  }

  // Add up the fees and the discounts
  let totalFees = 0;
  for (const fee of fees) {
    totalFees = totalFees + fee.price;
  }
  totalFees = Math.round(totalFees * 100) / 100;  // 165.94000000000003 → 165.94

  let totalDiscounts = 0;
  for (const d of discounts) {
    totalDiscounts = totalDiscounts + d.price;
  }
  totalDiscounts = Math.round(totalDiscounts * 100) / 100;

  // Print the summary
  console.log("===== DarkLens SUMMARY =====");
  console.log("DarkLens fees found:", fees.length);
  for (const fee of fees) {
    console.log("DarkLens  •", fee.label.replace(/\s+/g, " "), "→ ₹" + fee.price);
  }
  console.log("DarkLens total fees: ₹" + totalFees);
  console.log("DarkLens discounts found:", discounts.length);
  for (const d of discounts) {
    console.log("DarkLens  •", d.label.replace(/\s+/g, " "), "→ ₹" + d.price);
  }
  console.log("DarkLens total discounts: ₹" + totalDiscounts);
  console.log("DarkLens item total: " + (itemTotal !== null ? "₹" + itemTotal : "not found on this page"));
  console.log("DarkLens you pay: " + (total !== null ? "₹" + total : "not found on this page"));

  // Self-check: items + fees + discounts should equal what you pay
  if (itemTotal !== null && total !== null) {
    const expected = Math.round((itemTotal + totalFees + totalDiscounts) * 100) / 100;
    const gap = Math.round((total - expected) * 100) / 100;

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