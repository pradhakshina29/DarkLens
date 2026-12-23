// ===================== COLLECT MODE (dataset building) =====================
// Click the DarkLens icon in the toolbar (or press Ctrl+Shift+Y) on any shopping page. DarkLens saves every visible UI element
// (prices, fee rows, buttons, links, checkboxes, timers, banners, text) into a CSV file,
// with the labelling-guide columns + layout features + a SUGGESTED label.
// A human still checks every row: the "label" column is left empty on purpose.
//
// Uses helpers from content.js (loaded first): parsePrice, findRowText, findLabelOnSameLine,
// classifyRow, isVisible, getPageType, findBillBox, NUDGE.

const COLLECT_MAX = 400;  // safety limit per page
const MAX_TEXT = 120;     // longer texts are articles / SEO paragraphs, not UI elements
const SKIP_AREAS = "footer, nav, [role=contentinfo], [role=navigation]";  // site links, not the shopping flow

// A link inside a long list of links (cities, "trending searches", categories) is navigation, not UI to label
function inLinkList(el) {
  for (let box = el.parentElement, level = 0; box && level < 3; box = box.parentElement, level++) {
    if (box.querySelectorAll("a").length >= 8) return true;
  }
  return false;
}

// ---- Language: script first, then common Hindi/Tamil words written in English letters ----
const ROMAN_HI_TA = /\b(hai|karo|kar|nahi|nahin|chahiye|sirf|jaldi|abhi|lagega|bacha|pannunga|pannu|venaam|vendam|varum|innum|mattum|irukku|la mudinjidum)\b/i;

function detectLanguage(text) {
  const hi = /[ऀ-ॿ]/.test(text);
  const ta = /[஀-௿]/.test(text);
  const latin = /[a-zA-Z]{3,}/.test(text);
  if ((hi || ta) && latin) return "mixed";
  if (hi) return "hi";
  if (ta) return "ta";
  if (ROMAN_HI_TA.test(text)) return "mixed";
  return "en";
}

// ---- What kind of element is it? ----
const TIMER = /\b\d{1,2}:\d{2}(:\d{2})?\b|\b\d+\s*(h|hr|hrs|m|min|mins|s|sec)\s*(left|remaining)\b/i;

function elementType(el, text, priceRow) {
  const tag = el.tagName;
  const role = el.getAttribute("role") || "";
  if (tag === "INPUT" && el.type === "checkbox" || role === "checkbox") return "checkbox";
  if (tag === "INPUT" && el.type === "radio" || role === "radio") return "radio";
  if (TIMER.test(text) && !/^0:00$/.test(text.trim())) return "timer";  // "0:00" is a video player, not a countdown
  if (priceRow && ["fee", "items", "total", "discount"].includes(priceRow.kind)) return "fee_row";
  if (tag === "BUTTON" || role === "button" || (tag === "INPUT" && el.type === "submit")) return "button";
  if (tag === "A") return "link";
  const bg = getComputedStyle(el).backgroundColor;
  const box = el.getBoundingClientRect();
  if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent" && box.width > 250 && box.height < 120) return "banner";
  return "text";
}

// ---- Suggested label (a hint for the human, never the final label) ----
const URGENCY = /still available|\d+ (seats?|rooms?) left|left at this price|someone booked|booked \d+ times|limited[- ]time|last[- ]minute|बचा है|बची हैं|आखिरी|lightning deal|deal of the day|लाइटनिंग डील|मर्यादित वेळेची|மின்னல் டீல்|குறுகிய கால|சில மட்டுமே|மட்டுமே உள்ளது|सीमित समय|केवल \d+|बचे हैं|limited time deal|only \d+ left|\b\d+ left\b|jaldi|sirf \d+|few left|hurry|selling fast|ends in|ending soon|limited time|\d[\d,+]* (people|others|users) (are )?(viewing|looking|bought)|orders? from .* in the last|in high demand|सिर्फ|जल्दी|மட்டுமே|விரைவில்/i;
const SHAME = /no,? thanks?,? i|i don'?t (want|care|like|need)|i'?d rather|i prefer (paying|to pay)|nahi chahiye|venaam|வேண்டாம்|नहीं,/i;
const DOUBLE_NEG = /(uncheck|untick|deselect)[^.]*(don'?t|not|skip)|(don'?t|not)[^.]*(uncheck|untick)|untick mat/i;
const FORCED = /download (the )?app to|login to (continue|view)|sign ?up to (see|continue)/i;
const SUBSCRIPTION = /auto-?renew|free trial|₹\s?1 for \d+ (month|day)|cancel anytime/i;
const MERGED_FEE = /(taxes|tax|delivery|handling|platform)\s*(&|and)\s*(charges?|fees?|handling|delivery)/i;

function suggestLabel(item, nudgeCount) {
  const t = item.text;
  if ((item.element_type === "checkbox" || item.element_type === "radio") && item.preselected === "yes" && item.price > 0)
    return ["basket_sneaking", "paid option already ticked"];
  if (DOUBLE_NEG.test(t)) return ["trick_question", "double negative wording"];
  if (SHAME.test(t) && ["button", "link", "checkbox", "text"].includes(item.element_type))
    return ["confirm_shaming", "decline text uses guilt"];
  if (item.element_type === "timer" || URGENCY.test(t)) return ["false_urgency", "timer / stock / popularity pressure"];
  if (FORCED.test(t)) return ["forced_action", "must do something unrelated"];
  if (SUBSCRIPTION.test(t)) return ["subscription_trap", "cheap trial / auto-renew wording"];
  if (NUDGE.test(t)) return nudgeCount > 1 ? ["nagging", "repeat 'add ₹X more' prompt"] : ["none", "first spend-more prompt"];
  if (item.kind === "fee" && item.in_bill === "yes") {
    if (MERGED_FEE.test(t)) return ["interface_interference", "several charges merged in one line"];
    if (/\b(gst|govt|government)\b/i.test(t) && !/\b(fee|charge)/i.test(t)) return ["none", "tax added on top (guide 4.4)"];
    return ["drip_pricing", "fee in bill; fill shown_earlier"];
  }
  return ["none", ""];
}

// ---- Collect everything ----
function collectElements() {
  const host = location.hostname.replace(/^www\./, "");
  // "in.bookmyshow.com" → "bookmyshow", "www.amazon.in" → "amazon"
  const platform = host.split(".").filter(p => !["www", "in", "m", "com", "co"].includes(p))[0] || host;
  const items = [];
  const seen = new Set();
  const priceTexts = [];

  function add(el, text, extra) {
    text = (text || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > MAX_TEXT || items.length >= COLLECT_MAX) return;
    if (el.closest(SKIP_AREAS)) return;
    const key = text.replace(/^[☑☐]\s*/, "").toLowerCase();  // "☑ Add insurance ₹49" = "Add insurance ₹49"
    if (seen.has(key)) return;
    seen.add(key);

    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const item = Object.assign({
      text,
      price: parsePrice(text),
      kind: "",
      in_bill: "n/a",
      preselected: "n/a",
      font_size: parseFloat(style.fontSize),
      font_weight: style.fontWeight,
      color: style.color,
      bg_color: style.backgroundColor,
      opacity: style.opacity,
      struck: (style.textDecorationLine.includes("line-through") || !!el.closest("s, del, strike")) ? "yes" : "no",
      x: Math.round(box.left), y: Math.round(box.top + window.scrollY),
      width: Math.round(box.width), height: Math.round(box.height)
    }, extra);
    item._el = el;  // kept only while collecting (not written to the CSV)
    item.element_type = elementType(el, text, extra.priceRow);
    delete item.priceRow;
    items.push(item);
  }

  // 1) Checkboxes and radios (real inputs and custom ones), with their label text.
  //    Done first, so a price inside a checkbox label is saved as a checkbox, not as a plain price
  for (const el of document.querySelectorAll("input[type=checkbox], input[type=radio], [role=checkbox], [role=radio]")) {
    const holder = el.closest("label") || el.parentElement;
    const labelText = (el.labels && el.labels[0] ? el.labels[0].innerText : "") || (holder ? holder.innerText : "");
    const visibleEl = isVisible(el) ? el : holder;
    if (!visibleEl || !isVisible(visibleEl)) continue;
    const checked = el.checked ?? (el.getAttribute("aria-checked") === "true");
    const mark = checked ? "☑ " : "☐ ";
    add(visibleEl, mark + labelText, { preselected: checked ? "yes" : "no", priceRow: null });
    // make sure the type is right even if the label holder was measured
    items[items.length - 1] && (items[items.length - 1].element_type = el.type === "radio" || el.getAttribute("role") === "radio" ? "radio" : "checkbox");
  }

  // 2) Price rows, using the same logic as scanPage (Pass 1), crossed-out prices included
  const rows = [];
  for (const el of document.querySelectorAll("body *")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName) || el.closest("#darklens-badge")) continue;
    const text = el.innerText;
    if (!text || !text.includes("₹")) continue;
    if ([...el.children].some(c => (c.innerText || "").includes("₹")) || !isVisible(el)) continue;
    let rowText = findRowText(el, text) || (findLabelOnSameLine(el) + " " + text.trim());
    rowText = rowText.replace(/\s+/g, " ").trim();
    let price = parsePrice(text) ?? parsePrice(rowText);
    const kind = classifyRow(rowText, price);
    if (kind === "discount" && price > 0) price = -price;
    rows.push({ element: el, rowText, price, kind });
  }
  const billBox = rows.some(r => r.kind === "total") ? findBillBox(rows) : null;
  for (const r of rows) {
    priceTexts.push(r.rowText.toLowerCase());
    add(r.element, r.rowText, {
      price: r.price, kind: r.kind, priceRow: r,
      in_bill: billBox && billBox !== document.body ? (billBox.contains(r.element) ? "yes" : "no") : "n/a"
    });
  }

  // 3) Buttons and links
  for (const el of document.querySelectorAll("button, a, [role=button], input[type=submit]")) {
    if (el.closest("#darklens-badge") || !isVisible(el)) continue;
    const text = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim();
    if (text.length < 2 || text.length > 80) continue;
    if (el.tagName === "A" && !text.includes("₹") && inLinkList(el)) continue;
    add(el, text, { priceRow: null });
  }

  // 4) Other short texts (banners, timers, stock messages, notes) that aren't part of a price row
  for (const el of document.querySelectorAll("body *")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "BUTTON", "A", "OPTION"].includes(el.tagName)) continue;
    if (el.closest("#darklens-badge, button, a, [role=button]")) continue;
    const text = (el.innerText || "").trim();
    if (text.length < 3 || text.length > MAX_TEXT || text.includes("₹")) continue;
    if ([...el.children].some(c => (c.innerText || "").trim())) continue;  // innermost text only
    if (!isVisible(el)) continue;
    const low = text.toLowerCase();
    if (priceTexts.some(p => p.includes(low))) continue;  // e.g. "Platform fee" already in "Platform fee ₹14.99"
    add(el, text, { priceRow: null });
  }

  // Suggested labels (count spend-more prompts so the 2nd+ becomes nagging)
  let nudges = 0;
  const nudgeEls = [];
  const pageType = getPageType(rows);
  const stage = pageType === "checkout" ? "cart" : pageType === "product" ? "product" : rows.length >= 4 ? "listing" : "other";
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
  items.forEach((item, i) => {
    // Count each spend-more banner once (its inner text and the whole banner are the same prompt)
    if (NUDGE.test(item.text) && !nudgeEls.some(n => n.contains(item._el) || item._el.contains(n))) {
      nudges++;
      nudgeEls.push(item._el);
    }
    const [label, reason] = suggestLabel(item, nudges);
    item.id = platform + "_" + stamp + "_" + String(i + 1).padStart(4, "0");
    item.platform = platform;
    item.stage = stage;  // cart/checkout/payment can't be told apart automatically: fix by hand if needed
    item.language = detectLanguage(item.text);
    item.source = "real";
    item.shown_earlier = item.element_type === "fee_row" && item.kind === "fee" ? "" : "n/a";
    item.label = "";
    item.confidence = "";
    item.screenshot = platform + "_" + stamp + ".png";
    item.notes = "";
    item.suggested_label = label;
    item.suggested_reason = reason;
    item.url = location.href.split("?")[0];
  });
  return items;
}

const COLLECT_COLUMNS = ["id", "platform", "stage", "language", "source", "element_type", "text", "preselected",
  "shown_earlier", "label", "confidence", "screenshot", "notes", "suggested_label", "suggested_reason",
  "price", "kind", "in_bill", "struck", "font_size", "font_weight", "color", "bg_color", "opacity",
  "x", "y", "width", "height", "url"];

function toCsv(items) {
  const cell = v => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return "﻿" + [COLLECT_COLUMNS.join(","), ...items.map(it => COLLECT_COLUMNS.map(c => cell(it[c])).join(","))].join("\n");
}

function downloadCsv(items) {
  const blob = new Blob([toCsv(items)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "darklens_" + items[0].screenshot.replace(".png", ".csv");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function runCollect() {
  const items = collectElements();
  if (items.length === 0) {
    console.log("DarkLens COLLECT: nothing found on this page");
    return;
  }
  downloadCsv(items);
  const counts = {};
  for (const it of items) counts[it.suggested_label] = (counts[it.suggested_label] || 0) + 1;
  console.log("DarkLens COLLECT: saved " + items.length + " elements → " + items[0].screenshot.replace(".png", ".csv"), counts);
  showBadge(["🔍 DarkLens", "📥 Collected " + items.length + " elements", "Take a screenshot: " + items[0].screenshot]);
}

// Click the DarkLens icon in the toolbar (or Ctrl+Shift+Y): background.js sends this message
chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === "darklens-collect") runCollect();
});

// Backup shortcut while the page itself has focus: Alt+Shift+D
document.addEventListener("keydown", e => {
  if (e.altKey && e.shiftKey && e.code === "KeyD") {
    e.preventDefault();
    runCollect();
  }
});
