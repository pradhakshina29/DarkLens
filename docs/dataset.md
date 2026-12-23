# DarkLens dataset: files, sources and credits

| File | What it holds |
|---|---|
| `dataset/collected.csv` | Raw rows from collect mode |
| `dataset/labelled.csv` | The same rows with labels (`tools/autolabel.py`) |
| `dataset/labels_test.csv` | 34 hand-labelled rows from 4 carts |
| `dataset/targeted.csv` | Rows collected on purpose from Booking.com, Agoda, EaseMyTrip, MakeMyTrip, Cleartrip, ixigo and Mamaearth on 23 Dec 2026, plus fee rows from the Week 1 audit |
| `dataset/translated.csv` | Hindi, Tamil and code-mixed translations; training only |
| `dataset/final/` | `train.csv` and `test.csv`, made by `python tools/build_dataset.py` (not in git) |

## Rules
- The test set holds only real rows from sites used in India: no public data and no translations.
- Texts that differ only in numbers stay on the same side of the split.
- `targeted.csv` has no position or background colour, and public rows have no layout data at all. Do not train XGBoost on "missing" layout values: use only `labelled.csv` rows for layout features.
- Targeted rows are not a random sample, so do not use them to say how common a dark pattern is.

## Public data (training only, downloaded by the script)
- Mathur et al. (2019), *Dark Patterns at Scale: Findings from a Crawl of 11K Shopping Websites*. GPL-3.0. https://github.com/aruneshmathur/dark-patterns
- Yada et al. (2022), *Dark patterns in e-commerce: a dataset and its baseline evaluations*. Apache-2.0. https://github.com/yamanalab/ec-darkpattern
