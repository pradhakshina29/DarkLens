# DarkLens

Dark pattern and hidden-fee detector for Indian shopping apps.

DarkLens is a browser extension that follows the checkout journey (listing → cart → checkout → payment), finds fees that appear late, and maps manipulative UI patterns to India's 13 CCPA dark-pattern categories.

**Status:** Week 3 (Dec 2026). The Chrome extension (Manifest V3):
- finds every price on a cart or checkout page, separates item total, fees, discounts and the final total, and keeps only the rows inside the bill
- checks itself: `items + fees + discounts = total` (✅ / ❌)
- tracks the journey: remembers the product-page price and shows how much more you pay at checkout
- shows the result on the page: a badge with the fees and the % increase, red outlines on fee rows, green on the total
- **collect mode** (toolbar icon or Ctrl+Shift+Y) exports every UI element on a page to CSV with a suggested label, for building the dataset

Verified on live carts:

| Site | Bill check | You pay over the item price |
|---|---|---|
| Zomato | ✅ 228.57 + 120.32 = 348.89 | +52.64% |
| Zepto | ✅ 13 + 40 = 53 | +307.69% |
| Croma | ✅ 1474 + 0 = 1474 | 0% |
| Flipkart | ✅ 120 + 50 − 15 = 155 | +29.17% |

Next: a multilingual dataset (English, Hindi, Tamil, code-mixed) and classifiers (XGBoost + MuRIL), then the prove-it engine, screenshot mode and complaint generator.

## Docs
- [How content.js works](docs/how-content-js-works.md): every function explained
- [Category list](docs/categories.md): the 13 CCPA categories and how DarkLens will detect each one
- [Labelling guide](docs/labelling-guide.md): rules for building the multilingual dataset
- [Week 1 audit](docs/DarkLens_Audit_Week1.xlsx): 15 Indian apps checked up to the payment page
- [Test labels](dataset/labels_test.csv): the first 34 labelled UI elements

## Try it
1. Open `chrome://extensions` and turn on Developer mode
2. Click **Load unpacked** and pick the `Extensions` folder
3. Open a cart page: the badge appears bottom-right, and the console (F12) shows the `DarkLens` lines

## Build the dataset
1. On any shopping page, click the DarkLens icon in the toolbar (or press **Ctrl+Shift+Y**). DarkLens downloads `darklens_<site>_<time>.csv` with every visible element, its layout features and a `suggested_label`.
2. Take a screenshot with the name shown on the badge.
3. Run `python tools/merge_collected.py` to merge all downloaded files into `dataset/collected.csv`.
4. Fill in the `label` column using the labelling guide. `suggested_label` is only a hint.
